import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  JUPITER_LOCK_PROGRAM_ID,
  STREAMFLOW_PROGRAM_ID,
  type SearchEntry,
  type SnapshotSummary,
  type StudyResult,
  type TokenDetail,
  type TokenRow,
  type DayBar,
  type Lock,
  STUDY,
  bytesToBase58,
  placeboDays,
  selectStudyEvents,
  decodeVestingEscrow,
  vestingTotal,
  vestingUnlocked,
} from "@overhang/core";
import bs58 from "bs58";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoingeckoData } from "../src/coingecko.ts";
import { SOLANA_MAINNET_DAY, benchmarkStartDay, mergeStreams, runPipeline, studyCliffs } from "../src/pipeline.ts";

const load = (name: string) =>
  JSON.parse(readFileSync(new URL(`../../core/test/fixtures/${name}`, import.meta.url), "utf8")) as {
    recordedAtUnix?: number;
    accounts: { id: string; data: string }[];
  };
const sf = load("streamflow-accounts.json");
const jl = load("jupiter-lock-accounts.json");
const NOW = BigInt(jl.recordedAtUnix!);

// A fake RPC that serves the recorded mainnet accounts and applies memcmp
// filters and data slices the way a real node does.
function fakeRpc(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const { method, params } = JSON.parse(String(init!.body)) as { method: string; params: [string, { dataSlice: { offset: number; length: number }; filters: { memcmp: { offset: number; bytes: string } }[] }] };
  if (method !== "getProgramAccounts") throw new Error(`unexpected ${method} to ${String(input)}`);
  const [program, cfg] = params;
  const source = program === STREAMFLOW_PROGRAM_ID ? sf : program === JUPITER_LOCK_PROGRAM_ID ? jl : null;
  if (!source) throw new Error(`unknown program ${program}`);
  const result = source.accounts
    .map((a) => ({ id: a.id, data: Buffer.from(a.data, "base64") }))
    .filter(({ data }) =>
      cfg.filters.every((f) => {
        const want = bs58.decode(f.memcmp.bytes);
        return Buffer.from(data.subarray(f.memcmp.offset, f.memcmp.offset + want.length)).equals(Buffer.from(want));
      }),
    )
    .map(({ id, data }) => ({
      pubkey: id,
      account: { data: [data.subarray(cfg.dataSlice.offset, cfg.dataSlice.offset + cfg.dataSlice.length).toString("base64"), "base64"] },
    }));
  return Promise.resolve(new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result })));
}

// Synthetic Coingecko: every token trades at $1 with healthy volume, except one
// token left unpriced; history is flat so the study has prices to work with.
const JSON_HEADERS = { headers: { "content-type": "application/json" } };

function fakeCoingecko(unpriced: string, noDerivatives = false) {
  const seen: string[] = [];
  return vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input));
    const path = decodeURIComponent(url.pathname);
    if (path.includes("/tokens/multi/")) {
      const addrs = path.split("/tokens/multi/")[1]!.split(",");
      seen.push(...addrs);
      return new Response(JSON.stringify({
        data: addrs.map((address) => ({
          id: address, type: "token", relationships: {},
          attributes: {
            address, name: `Token ${address.slice(0, 4)}`, symbol: address.slice(0, 4), decimals: 6,
            price_usd: address === unpriced ? null : "1", volume_usd: { h24: "500000" }, total_reserve_in_usd: "2000000",
            fdv_usd: "100000000", market_cap_usd: null, total_supply: "1", normalized_total_supply: "0.001",
            coingecko_coin_id: `coin-${address}`, image_url: null, last_trade_timestamp: new Date(Number(NOW) * 1000).toISOString(),
          },
        })),
      }), JSON_HEADERS);
    }
    if (path.includes("/ohlcv/day")) {
      const before = Number(url.searchParams.get("before_timestamp"));
      const list = Array.from({ length: 1000 }, (_, i) => [before - i * 86_400, 1, 1, 1, 1, 50_000]);
      return new Response(JSON.stringify({ data: { id: "o", type: "ohlcv", attributes: { ohlcv_list: list } }, meta: {} }), JSON_HEADERS);
    }
    if (path.endsWith("/coins/markets")) return new Response("[]", JSON_HEADERS);
    if (path.endsWith("/derivatives/exchanges") && noDerivatives) return new Response("[]", JSON_HEADERS);
    if (path.endsWith("/derivatives/exchanges")) {
      return new Response(JSON.stringify([{ id: "ex1", name: "Test Futures", number_of_perpetual_pairs: 2, url: "https://ex.test" }]), JSON_HEADERS);
    }
    if (path.endsWith("/derivatives/exchanges/ex1")) {
      const ticker = (address: string, over: object) => ({
        symbol: "PERP-USDT", coin_id: `coin-${address}`, contract_type: "perpetual", trade_url: "https://ex.test/futures/PERP",
        open_interest_usd: 1000, converted_volume: { usd: "500" }, last_traded: Number(NOW) - 60, expired_at: null, ...over,
      });
      // each token gets one live market and one that has not traded for a week, which must not count
      const tickers = seen.flatMap((a) => [ticker(a, {}), ticker(a, { symbol: "OLD-USDT", last_traded: Number(NOW) - 7 * 86_400 })]);
      return new Response(JSON.stringify({ name: "Test Futures", tickers }), JSON_HEADERS);
    }
    if (path.endsWith("/coins/solana/market_chart/range")) {
      const from = Number(url.searchParams.get("from"));
      const to = Number(url.searchParams.get("to"));
      const prices: number[][] = [];
      for (let t = Math.ceil(from / 86_400) * 86_400; t <= to; t += 86_400) prices.push([t * 1000, 100]);
      return new Response(JSON.stringify({ prices, market_caps: [], total_volumes: [] }), JSON_HEADERS);
    }
    throw new Error(`unexpected Coingecko call ${path}`);
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("runPipeline on recorded mainnet accounts", () => {
  it("writes a consistent snapshot", async () => {
    vi.stubGlobal("fetch", vi.fn(fakeRpc));
    const firstLiveMint = bytesToBase58(Buffer.from(jl.accounts[0]!.data, "base64").subarray(40, 72));
    const cgFetch = fakeCoingecko(firstLiveMint);
    const cg = new CoingeckoData({ apiKey: "k", tier: "pro", requestsPerMinute: 600_000, fetchImpl: cgFetch });
    const top = mkdtempSync(join(tmpdir(), "overhang-snap-"));
    // the flat layout of earlier versions, and a file the pipeline does not own
    writeFileSync(join(top, "tokens.json"), "[]");
    writeFileSync(join(top, "notes.txt"), "keep");

    const summary = await runPipeline({ rpcUrl: "http://rpc.test", cg, outDir: top, now: NOW });

    // summary.json at the top, everything else in the folder named by its time
    expect(readdirSync(top).sort()).toEqual([String(NOW), "notes.txt", "summary.json"]);
    const out = join(top, String(NOW));
    const read = <T>(p: string) => JSON.parse(readFileSync(join(out, p), "utf8")) as T;
    const written = JSON.parse(readFileSync(join(top, "summary.json"), "utf8")) as SnapshotSummary;
    expect(written).toEqual(summary);
    expect(written.coingeckoCalls).toBe(cgFetch.mock.calls.length);

    const tokens = read<TokenRow[]>("tokens.json");
    const search = read<SearchEntry[]>("search.json");
    expect(tokens.length).toBe(summary.coverage.tokensReliable);
    expect(tokens.every((t) => t.reliable && t.flags.length === 0)).toBe(true);
    // the unpriced token is never listed, and coverage counts only tokens with a real price
    expect(search.some((s) => s.m === firstLiveMint)).toBe(false);

    // perp markets attach by coin ID: the live market counts, the idle one does not
    expect(tokens.length).toBeGreaterThan(0);
    for (const t of tokens) expect(t.perps).toMatchObject({ markets: 1, exchanges: 1, openInterestUsd: 1000, volume24hUsd: 500 });
    const first = read<TokenDetail>(`token/${tokens[0]!.mint}.json`);
    expect(first.token.perps!.top[0]).toMatchObject({ exchange: "Test Futures", url: "https://ex.test/futures/PERP" });
    expect(summary.coverage.tokensPriced).toBe(search.length);

    // every wallet with a live lock can be looked up: priced tokens in recipients/,
    // everything else in others/ with the reason market context is missing
    const others: Record<string, { m: string; s: string | null; r: string; n: number }[]> = {};
    for (const f of readdirSync(join(out, "others"))) Object.assign(others, read<typeof others>(`others/${f}`));
    const priced: Record<string, string[]> = {};
    for (const f of readdirSync(join(out, "recipients"))) Object.assign(priced, read<typeof priced>(`recipients/${f}`));
    const unpricedEntries = Object.values(others).flat().filter((o) => o.m === firstLiveMint);
    expect(unpricedEntries.length).toBeGreaterThan(0);
    expect(unpricedEntries.every((o) => o.r === "no_price" && o.n > 0)).toBe(true);
    const liveRecipients = new Set(
      jl.accounts
        .map((a) => decodeVestingEscrow(a.id, Buffer.from(a.data, "base64")))
        .filter((e) => e.cancelledAt === 0n && vestingUnlocked(e, NOW) < vestingTotal(e))
        .map((e) => e.recipient),
    );
    for (const w of liveRecipients) expect(w in priced || w in others, w).toBe(true);

    // a detail file for every searchable token, and nothing else
    const details = readdirSync(join(out, "token")).sort();
    expect(details).toEqual(search.map((s) => `${s.m}.json`).sort());
    const detail = read<TokenDetail>(`token/${tokens[0]!.mint}.json`);
    expect(detail.locks.length).toBe(Math.min(detail.locksTotal, 250));
    expect(detail.token.mint).toBe(tokens[0]!.mint);
    for (const l of detail.locks) {
      if (l.nextRelease) {
        expect(l.nextRelease.time).toBeGreaterThan(Number(NOW));
        expect(l.nextRelease.amount).toBeGreaterThan(0);
      } else {
        expect(l.remaining).toBe(0);
      }
    }

    // recipient shards are keyed by the first character of the wallet
    for (const f of readdirSync(join(out, "recipients"))) {
      const shard = read<Record<string, string[]>>(`recipients/${f}`);
      for (const [wallet, mints] of Object.entries(shard)) {
        expect(`${wallet[0]}.json`).toBe(f);
        for (const m of mints) expect(existsSync(join(out, "token", `${m}.json`))).toBe(true);
      }
    }

    // history requests end at the last second of a UTC day, so they repeat
    // identically all day and the cache can serve them
    const befores = cgFetch.mock.calls
      .map(([u]) => new URL(String(u)))
      .filter((u) => u.pathname.includes("/ohlcv/day"))
      .map((u) => Number(u.searchParams.get("before_timestamp")));
    expect(befores.length).toBeGreaterThan(0);
    for (const b of befores) expect((b + 1) % 86_400).toBe(0);

    // every candidate event is either measured or counted as skipped
    const study = read<StudyResult>("study.json");
    const skipped = Object.values(study.skipped).reduce((n, x) => n + x, 0);
    expect(study.events.length + skipped).toBe(study.candidates);
    expect(study.summary.events.full.n).toBe(study.events.length);
    // the fake makes every cliff material and every price flat, so events are measured and move zero
    expect(study.events.length).toBeGreaterThan(0);
    for (const e of study.events) expect(e.full).toBeCloseTo(0, 12);

    // a later calendar-only run replaces the old folder and carries the study over
    const later = NOW + 3_600n;
    await runPipeline({ rpcUrl: "http://rpc.test", cg, outDir: top, now: later, study: false });
    expect(readdirSync(top).sort()).toEqual([String(later), "notes.txt", "summary.json"]);
    expect(JSON.parse(readFileSync(join(top, String(later), "study.json"), "utf8"))).toEqual(study);
  });
});

describe("runPipeline without derivatives data", () => {
  it("leaves the perp field out instead of claiming no token has a perp market", async () => {
    vi.stubGlobal("fetch", vi.fn(fakeRpc));
    const firstLiveMint = bytesToBase58(Buffer.from(jl.accounts[0]!.data, "base64").subarray(40, 72));
    const cg = new CoingeckoData({ apiKey: "k", tier: "pro", requestsPerMinute: 600_000, fetchImpl: fakeCoingecko(firstLiveMint, true) });
    const top = mkdtempSync(join(tmpdir(), "overhang-noperps-"));
    await runPipeline({ rpcUrl: "http://rpc.test", cg, outDir: top, now: NOW, study: false });
    const tokens = JSON.parse(readFileSync(join(top, String(NOW), "tokens.json"), "utf8")) as TokenRow[];
    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens.every((t) => !("perps" in t))).toBe(true);
  });
});

describe("benchmarkStartDay", () => {
  it("never reaches back before Solana mainnet, even for cliffs dated near 1970", () => {
    expect(benchmarkStartDay([3, 20_000])).toBe(SOLANA_MAINNET_DAY);
    expect(benchmarkStartDay([20_100, 20_000])).toBe(20_000);
  });
});

describe("studyCliffs", () => {
  const D = 86_400n;
  const today = 20_500;
  const lock = (cliffDay: number): Lock => ({
    source: "streamflow", id: `l${cliffDay}`, mint: "A", recipient: "r", funder: "f",
    total: 1_000n, cliffTime: BigInt(cliffDay) * D + 3_600n, cliffAmount: 500n, end: BigInt(cliffDay + 100) * D,
    unlocked: () => 0n, nextReleaseAfter: () => null,
  });
  const bars = new Map<number, DayBar>();
  for (let d = today - 400; d < today; d++) bars.set(d, { day: d, close: 1, volumeUsd: 10_000 });

  it("keeps ordinary windows away from a cliff too recent to measure", () => {
    const recent = today - 5;
    const { measurable, known } = studyCliffs([lock(today - 300), lock(recent)], BigInt(today) * D);
    expect(measurable.map((e) => e.day)).toEqual([today - 300]);
    const material = selectStudyEvents(known.get("A")!, 0, 1_000, 0.01).material.map((e) => e.day);
    expect(material).toContain(recent);
    const days = placeboDays("A", bars, material, 50);
    expect(days.length).toBeGreaterThan(0);
    for (const d of days) expect(Math.abs(d - recent)).toBeGreaterThanOrEqual(STUDY.minGapDays);
    // measured cliffs alone would let an ordinary window sit on top of the recent one
    const loose = placeboDays("A", bars, measurable.map((e) => e.day), 50);
    expect(loose.some((d) => Math.abs(d - recent) < STUDY.minGapDays)).toBe(true);
  });
});

describe("mergeStreams", () => {
  it("counts a stream that closed between the two scans once, in its closed state", () => {
    const merged = mergeStreams([{ id: "s", closed: false }, { id: "u", closed: false }], [{ id: "s", closed: true }, { id: "t", closed: true }]);
    expect(merged).toEqual([{ id: "u", closed: false }, { id: "s", closed: true }, { id: "t", closed: true }]);
  });
});
