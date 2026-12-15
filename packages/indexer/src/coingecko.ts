import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import Coingecko from "@coingecko/coingecko-typescript";
import type { PerpTicker } from "@overhang/core";
import { mapLimit } from "./pool.ts";

const NETWORK = "solana";
// tokens/multi accepts up to 30 addresses per call
export const MULTI_BATCH = 30;

export interface TokenMarket {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  priceUsd: number | null;
  volume24hUsd: number;
  liquidityUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  // raw base units, as Coingecko returns it
  totalSupply: string;
  // decimal-adjusted; Coingecko's FDV is price times this
  normalizedTotalSupply: number | null;
  coingeckoCoinId: string | null;
  imageUrl: string | null;
  lastTradeAt: string | null;
}

export interface TokenInfo {
  address: string;
  categories: string[];
  gtCategoryIds: string[];
  holders: number | null;
  gtScore: number | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  imageUrl: string | null;
  websites: string[];
  twitter: string | null;
}

export interface Candle {
  // unix seconds, start of the candle
  t: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number;
}

export interface CoingeckoOptions {
  apiKey: string;
  tier: "pro" | "demo";
  requestsPerMinute?: number;
  cacheDir?: string;
  fetchImpl?: typeof fetch;
}

const num = (v: string | null | undefined): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// Spaces requests evenly so a long run never trips the per-minute limit.
class Pacer {
  private next = 0;
  constructor(private readonly gapMs: number) {}
  async wait(): Promise<void> {
    const now = Date.now();
    const at = Math.max(now, this.next);
    this.next = at + this.gapMs;
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
  }
}

export class CoingeckoData {
  private readonly client: Coingecko;
  private readonly pacer: Pacer;
  private readonly cacheDir: string | undefined;
  calls = 0;
  cacheHits = 0;

  constructor(opts: CoingeckoOptions) {
    this.client = new Coingecko({
      ...(opts.tier === "pro" ? { proAPIKey: opts.apiKey, environment: "pro" as const } : { demoAPIKey: opts.apiKey, environment: "demo" as const }),
      maxRetries: 4,
      timeout: 60_000,
      ...(opts.fetchImpl ? { fetch: opts.fetchImpl } : {}),
    });
    // stay under the plan limit with headroom for retries
    const rpm = opts.requestsPerMinute ?? (opts.tier === "pro" ? 400 : 25);
    this.pacer = new Pacer(Math.ceil(60_000 / rpm));
    this.cacheDir = opts.cacheDir;
  }

  // Disk cache keyed by request. History older than a day never changes, so the
  // study can be re-run without spending the monthly call budget again.
  private async cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    if (!this.cacheDir) return this.counted(load);
    const file = join(this.cacheDir, createHash("sha256").update(key).digest("hex").slice(0, 32) + ".json");
    try {
      const hit = JSON.parse(await readFile(file, "utf8")) as { at: number; value: T };
      if (Date.now() - hit.at < ttlMs) {
        this.cacheHits++;
        return hit.value;
      }
    } catch {
      // missing or unreadable: fetch fresh
    }
    const value = await this.counted(load);
    await mkdir(this.cacheDir, { recursive: true });
    await writeFile(file, JSON.stringify({ at: Date.now(), key, value }));
    return value;
  }

  private async counted<T>(load: () => Promise<T>): Promise<T> {
    await this.pacer.wait();
    this.calls++;
    return load();
  }

  // includeInactive also returns tokens whose pools have all gone quiet, priced at
  // their last swap; the study needs those so dead tokens are not silently dropped.
  async tokenMarkets(mints: string[], ttlMs = 30 * 60_000, includeInactive = false): Promise<Map<string, TokenMarket>> {
    const out = new Map<string, TokenMarket>();
    const batches: string[][] = [];
    for (let i = 0; i < mints.length; i += MULTI_BATCH) batches.push(mints.slice(i, i + MULTI_BATCH));
    const responses = await mapLimit(batches, 8, (batch) =>
      this.cached(`multi:${includeInactive}:${batch.join(",")}`, ttlMs, () =>
        this.client.onchain.networks.tokens.multi.getAddresses(batch.join(","), {
          network: NETWORK,
          ...(includeInactive ? { include_inactive_source: true } : {}),
        }),
      ),
    );
    for (const res of responses) {
      if (!Array.isArray(res?.data)) throw new Error(`Coingecko tokens/multi returned an unexpected body: ${JSON.stringify(res).slice(0, 200)}`);
      for (const t of res.data) {
        const a = t.attributes;
        out.set(a.address, {
          address: a.address,
          symbol: a.symbol,
          name: a.name,
          decimals: a.decimals,
          priceUsd: num(a.price_usd),
          volume24hUsd: num(a.volume_usd?.h24) ?? 0,
          liquidityUsd: num(a.total_reserve_in_usd) ?? 0,
          fdvUsd: num(a.fdv_usd),
          marketCapUsd: num(a.market_cap_usd),
          totalSupply: a.total_supply,
          normalizedTotalSupply: num(a.normalized_total_supply),
          coingeckoCoinId: a.coingecko_coin_id,
          imageUrl: a.image_url,
          lastTradeAt: a.last_trade_timestamp ?? null,
        });
      }
    }
    return out;
  }

  async tokenInfo(mint: string, ttlMs = 24 * 3_600_000): Promise<TokenInfo | null> {
    try {
      const res = await this.cached(`info:${mint}`, ttlMs, () => this.client.onchain.networks.tokens.info.get(mint, { network: NETWORK }));
      const a = res.data.attributes;
      return {
        address: a.address,
        categories: a.categories ?? [],
        gtCategoryIds: a.gt_category_ids ?? [],
        holders: a.holders?.count ?? null,
        gtScore: a.gt_score ?? null,
        mintAuthority: a.mint_authority,
        freezeAuthority: a.freeze_authority,
        imageUrl: a.image_url,
        websites: a.websites ?? [],
        twitter: a.twitter_handle,
      };
    } catch (err) {
      if (err instanceof Coingecko.NotFoundError) return null;
      throw err;
    }
  }

  // Every Coingecko coin id in a category, across all pages.
  async categoryCoinIds(category: string, ttlMs = 24 * 3_600_000): Promise<Set<string>> {
    const ids = new Set<string>();
    for (let page = 1; page <= 40; page++) {
      const rows = await this.cached(`category:${category}:${page}`, ttlMs, () =>
        this.client.coins.markets.get({ vs_currency: "usd", category, per_page: 250, page }),
      );
      for (const r of rows) ids.add(r.id);
      if (rows.length < 250) break;
    }
    return ids;
  }

  // The OHLCV endpoint returns at most about six months of daily candles per call
  // whatever `limit` says (verified: 183 candles for KMNO, JUP and BONK), so walk
  // backwards page by page until `from` is covered or the history runs out.
  async dailyHistory(mint: string, from: number, to: number, maxPages = 8): Promise<Candle[]> {
    const byT = new Map<number, Candle>();
    let before = to;
    for (let page = 0; page < maxPages; page++) {
      const candles = await this.dailyCandles(mint, before);
      if (candles.length === 0) break;
      for (const c of candles) byT.set(c.t, c);
      const oldest = candles[0]!.t;
      if (oldest <= from || oldest - 1 >= before) break;
      before = oldest - 1;
    }
    return [...byT.values()].sort((a, b) => a.t - b.t);
  }

  // Daily USD price of a Coingecko coin, aggregated across markets. Points come at
  // 00:00 UTC, so the price at the midnight that starts day d+1 is used as day d's close.
  // Every perpetual market Coingecko tracks: the exchange list, then each exchange's
  // tickers, which carry the coin ID and a link to the exact market. Only the fields
  // Overhang uses are cached. One exchange failing is skipped, not fatal.
  async perpetualTickers(ttlMs = 6 * 3_600_000): Promise<{ tickers: PerpTicker[]; failed: number }> {
    const exchanges: { id: string; name: string; perps: number }[] = [];
    for (let page = 1; page <= 10; page++) {
      const rows = await this.cached(`deriv-exchanges:${page}`, ttlMs, () =>
        this.client.derivatives.exchanges.get({ per_page: 250, page }),
      );
      for (const e of rows) exchanges.push({ id: e.id, name: e.name, perps: e.number_of_perpetual_pairs ?? 0 });
      if (rows.length < 250) break;
    }
    let failed = 0;
    const perExchange = await mapLimit(
      exchanges.filter((e) => e.perps > 0),
      4,
      async (e) => {
        try {
          return await this.cached(`deriv-tickers:${e.id}`, ttlMs, async () => {
            const res = await this.client.derivatives.exchanges.getID(e.id, { include_tickers: "unexpired" });
            return (res.tickers ?? []).map(
              (t): PerpTicker => ({
                exchange: e.name,
                symbol: t.symbol,
                coinId: t.coin_id || null,
                contractType: t.contract_type,
                url: t.trade_url || null,
                openInterestUsd: num(String(t.open_interest_usd ?? "")),
                volume24hUsd: num(t.converted_volume?.usd),
                lastTraded: typeof t.last_traded === "number" ? t.last_traded : null,
                expiredAt: typeof t.expired_at === "number" ? t.expired_at : null,
              }),
            );
          });
        } catch {
          failed++;
          return [] as PerpTicker[];
        }
      },
    );
    return { tickers: perExchange.flat(), failed };
  }

  async coinDailyCloses(coinId: string, from: number, to: number, ttlMs = 24 * 3_600_000): Promise<{ day: number; close: number }[]> {
    const res = await this.cached(`coin-range:${coinId}:${from}:${to}`, ttlMs, () =>
      this.client.coins.marketChart.getRange(coinId, { vs_currency: "usd", from: String(from), to: String(to), interval: "daily" }),
    );
    const out = new Map<number, number>();
    for (const [ms, price] of res.prices ?? []) {
      if (ms === undefined || price === undefined) continue;
      const t = Math.floor(ms / 1000);
      if (t % 86_400 !== 0) continue; // only the midnight points are closes
      out.set(t / 86_400 - 1, price);
    }
    return [...out].map(([day, close]) => ({ day, close })).sort((a, b) => a.day - b.day);
  }

  // Daily candles up to `before` (inclusive), oldest first. Candles from pools
  // that have since gone inactive are included, so dead tokens stay in the study.
  async dailyCandles(mint: string, before: number, limit = 1000, ttlMs = 7 * 24 * 3_600_000): Promise<Candle[]> {
    try {
      const res = await this.cached(`ohlcv:day:${mint}:${before}:${limit}`, ttlMs, () =>
        this.client.onchain.networks.tokens.ohlcv.getTimeframe("day", {
          network: NETWORK,
          token_address: mint,
          before_timestamp: before,
          limit,
          include_inactive_source: true,
        }),
      );
      return res.data.attributes.ohlcv_list
        .map(([t, o, h, l, c, v]) => ({ t: t!, open: o!, high: h!, low: l!, close: c!, volumeUsd: v! }))
        .sort((x, y) => x.t - y.t);
    } catch (err) {
      // the API answers 422 "Token not found in pool" for some tokens with no usable pool
      if (err instanceof Coingecko.NotFoundError || err instanceof Coingecko.UnprocessableEntityError) return [];
      throw err;
    }
  }
}
