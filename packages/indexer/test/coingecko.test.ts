import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { CoingeckoData, MULTI_BATCH } from "../src/coingecko.ts";

// Synthetic response bodies in the shape the SDK types document; not real market data.
const token = (address: string, price: string | null) => ({
  id: `solana_${address}`,
  type: "token",
  attributes: {
    address, name: `Token ${address}`, symbol: address.slice(0, 3), decimals: 6, price_usd: price,
    volume_usd: { h24: "1234.5" }, total_reserve_in_usd: "50000", fdv_usd: null, market_cap_usd: "1000000",
    total_supply: "1000000000", normalized_total_supply: "1000", coingecko_coin_id: null, image_url: null,
  },
  relationships: {},
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function client(f: typeof fetch, cacheDir?: string) {
  return new CoingeckoData({ apiKey: "test-key", tier: "pro", requestsPerMinute: 60_000, fetchImpl: f, ...(cacheDir ? { cacheDir } : {}) });
}

describe("CoingeckoData", () => {
  it("batches token lookups by 30 and sends the pro key header", async () => {
    const mints = Array.from({ length: MULTI_BATCH + 1 }, (_, i) => `M${i}`);
    const f = vi.fn<typeof fetch>(async (input) => {
      const path = decodeURIComponent(new URL(String(input)).pathname);
      const addrs = path.split("/tokens/multi/")[1]!.split(",");
      return json({ data: addrs.map((a) => token(a, a === "M0" ? null : "0.5")) });
    });
    const out = await client(f).tokenMarkets(mints);
    expect(f).toHaveBeenCalledTimes(2);
    const [url, init] = f.mock.calls[0]!;
    expect(String(url)).toContain("pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/multi/");
    expect(new Headers(init!.headers).get("x-cg-pro-api-key")).toBe("test-key");
    expect(out.size).toBe(MULTI_BATCH + 1);
    expect(out.get("M1")).toMatchObject({ priceUsd: 0.5, volume24hUsd: 1234.5, liquidityUsd: 50_000, fdvUsd: null, decimals: 6 });
    expect(out.get("M0")!.priceUsd).toBeNull();
  });

  it("asks for inactive pools in history and returns candles oldest first", async () => {
    const f = vi.fn<typeof fetch>(async () =>
      json({ data: { id: "x", type: "ohlcv", attributes: { ohlcv_list: [[200, 1, 2, 0.5, 1.5, 10], [100, 1, 1, 1, 1, 5]] } }, meta: {} }),
    );
    const candles = await client(f).dailyCandles("MINT", 1_000);
    const url = new URL(String(f.mock.calls[0]![0]));
    expect(url.pathname).toBe("/api/v3/onchain/networks/solana/tokens/MINT/ohlcv/day");
    expect(url.searchParams.get("include_inactive_source")).toBe("true");
    expect(url.searchParams.get("before_timestamp")).toBe("1000");
    expect(candles.map((c) => c.t)).toEqual([100, 200]);
    expect(candles[1]).toEqual({ t: 200, open: 1, high: 2, low: 0.5, close: 1.5, volumeUsd: 10 });
  });

  it("returns null for a token Coingecko does not know", async () => {
    const f = vi.fn<typeof fetch>(async () => json({ errors: [{ status: "404", title: "Not Found" }] }, 404));
    await expect(client(f).tokenInfo("NOPE")).resolves.toBeNull();
  });

  it("treats 422 Token not found in pool as no history", async () => {
    const f = vi.fn<typeof fetch>(async () =>
      json({ status: { error_code: 422, error_message: "Token not found in pool" } }, 422),
    );
    await expect(client(f).dailyCandles("X", 1_000)).resolves.toEqual([]);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("pages history backwards until the requested start is covered", async () => {
    const D = 86_400;
    // the fake serves 10 days per call ending at `before`, the way the real API caps each call
    const f = vi.fn<typeof fetch>(async (input) => {
      const before = Number(new URL(String(input)).searchParams.get("before_timestamp"));
      const last = Math.floor(before / D) * D;
      const list = Array.from({ length: 10 }, (_, i) => [last - i * D, 1, 1, 1, 1, 1]).filter(([t]) => t! >= 50 * D);
      return json({ data: { id: "x", type: "ohlcv", attributes: { ohlcv_list: list } }, meta: {} });
    });
    const candles = await client(f).dailyHistory("M", 75 * D, 100 * D - 1);
    expect(f).toHaveBeenCalledTimes(3);
    expect(candles[0]!.t).toBe(70 * D);
    expect(candles.at(-1)!.t).toBe(99 * D);
    expect(new Set(candles.map((c) => c.t)).size).toBe(candles.length);
  });

  it("stops paging when the history runs out", async () => {
    const f = vi.fn<typeof fetch>(async () => json({ data: { id: "x", type: "ohlcv", attributes: { ohlcv_list: [] } }, meta: {} }));
    await expect(client(f).dailyHistory("M", 0, 1_000_000)).resolves.toEqual([]);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("uses the midnight price that starts a day as the previous day's close", async () => {
    const f = vi.fn<typeof fetch>(async () =>
      json({ prices: [[86_400_000 * 10, 100], [86_400_000 * 11, 110], [86_400_000 * 11 + 3_600_000, 999]], market_caps: [], total_volumes: [] }),
    );
    const closes = await client(f).coinDailyCloses("solana", 0, 86_400 * 12);
    expect(closes).toEqual([{ day: 9, close: 100 }, { day: 10, close: 110 }]);
  });

  it("serves a repeat request from the disk cache without calling the API", async () => {
    const dir = mkdtempSync(join(tmpdir(), "overhang-cache-"));
    const f = vi.fn<typeof fetch>(async () => json({ data: [token("A", "1")] }));
    const a = client(f, dir);
    await a.tokenMarkets(["A"]);
    const b = client(f, dir);
    const again = await b.tokenMarkets(["A"]);
    expect(f).toHaveBeenCalledTimes(1);
    expect(b.cacheHits).toBe(1);
    expect(again.get("A")!.priceUsd).toBe(1);
  });

  it("walks category pages until a short page", async () => {
    const f = vi.fn<typeof fetch>(async (input) => {
      const page = Number(new URL(String(input)).searchParams.get("page"));
      const n = page === 1 ? 250 : 3;
      return json(Array.from({ length: n }, (_, i) => ({ id: `coin-${page}-${i}` })));
    });
    const ids = await client(f).categoryCoinIds("stablecoins");
    expect(f).toHaveBeenCalledTimes(2);
    expect(ids.size).toBe(253);
  });
});
