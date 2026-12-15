import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  ATTRIBUTION,
  DETAIL_LOCK_LIMIT,
  EXCLUDED_CATEGORIES,
  JUPITER_LOCK_PROGRAM_ID,
  type CliffEvent,
  type PerpSummary,
  type WindowReturns,
  type Lock,
  SECONDS_PER_DAY,
  SNAPSHOT_VERSION,
  STREAMFLOW_PROGRAM_ID,
  STUDY,
  type DayBar,
  type DayRow,
  type EventRow,
  type LockRow,
  type MarketSnapshot,
  type OtherRecipientIndex,
  type RecipientIndex,
  type SearchEntry,
  type SnapshotSummary,
  type StudyResult,
  type TokenDetail,
  type TokenRow,
  type TokenSchedule,
  buildSchedules,
  cliffEvents,
  computeMetrics,
  isExcluded,
  lockFromStreamflow,
  lockFromVestingEscrow,
  placeboDays,
  seedFrom,
  selectStudyEvents,
  summarize,
  summarizePerps,
  windowReturns,
  withinTokenExcess,
  withinTokenGap,
} from "@overhang/core";
import type { CoingeckoData, TokenMarket } from "./coingecko.ts";
import { mapLimit } from "./pool.ts";
import { scanJupiterLock, scanStreamflow, scanStreamflowClosed } from "./scan.ts";

const D = BigInt(SECONDS_PER_DAY);
const HORIZON_DAYS = 90;
// study events smaller than this are noise, not supply hitting a market
const MIN_EVENT_USD = 1_000;
// Solana mainnet beta launched on 16 March 2020; some lock accounts carry cliff
// times near 1970, which are data errors, not unlocks
export const SOLANA_MAINNET_DAY = 18_337;

export function benchmarkStartDay(cliffDays: number[]): number {
  return Math.max(SOLANA_MAINNET_DAY, cliffDays.reduce((m, d) => Math.min(m, d), Number.POSITIVE_INFINITY));
}
// and a cliff must release at least this share of total supply to count as material
const MIN_EVENT_SUPPLY_SHARE = 0.01;
const SIZE_BUCKETS = [
  { label: "under 1 day of volume", minDays: 0, maxDays: 1 },
  { label: "1 to 5 days of volume", minDays: 1, maxDays: 5 },
  { label: "5 or more days of volume", minDays: 5, maxDays: null },
] as const;

export interface PipelineOptions {
  rpcUrl: string;
  cg: CoingeckoData;
  outDir: string;
  now?: bigint;
  study?: boolean;
  log?: (msg: string) => void;
}

const toMarket = (t: TokenMarket): MarketSnapshot => ({
  symbol: t.symbol,
  name: t.name,
  decimals: t.decimals,
  priceUsd: t.priceUsd,
  volume24hUsd: t.volume24hUsd,
  liquidityUsd: t.liquidityUsd,
  fdvUsd: t.fdvUsd,
  totalSupply: t.normalizedTotalSupply,
  coingeckoCoinId: t.coingeckoCoinId,
  lastTradeAt: t.lastTradeAt,
});

function ui(raw: bigint, decimals: number): number {
  return Number(raw) / 10 ** decimals;
}

function dayRows(days: TokenSchedule["days"], decimals: number): DayRow[] {
  return days.map((d) => ({ day: d.day, cliff: ui(d.cliff, decimals), linear: ui(d.linear, decimals), locks: d.locks }));
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await writeFile(path, JSON.stringify(value));
}

async function previousSnapshotDir(outDir: string): Promise<string | null> {
  try {
    const prev = JSON.parse(await readFile(join(outDir, "summary.json"), "utf8")) as { asOfUnix?: unknown };
    return typeof prev.asOfUnix === "number" ? String(prev.asOfUnix) : null;
  } catch {
    return null;
  }
}

// Only folders this pipeline names (all digits) and the flat layout it used
// before; anything else in the output directory is left alone.
const LEGACY = new Set(["token", "recipients", "others", "tokens.json", "search.json", "study.json"]);
async function removeOldSnapshots(outDir: string, keep: string): Promise<void> {
  for (const name of await readdir(outDir)) {
    if (name !== keep && (/^\d+$/.test(name) || LEGACY.has(name))) await rm(join(outDir, name), { recursive: true, force: true });
  }
}

export async function runPipeline(opts: PipelineOptions): Promise<SnapshotSummary> {
  const log = opts.log ?? (() => {});
  const now = opts.now ?? BigInt(Math.floor(Date.now() / 1000));
  const nowUnix = Number(now);
  const { cg } = opts;

  log("scanning Streamflow and Jupiter Lock");
  const sf = await scanStreamflow(opts.rpcUrl, now);
  const jl = await scanJupiterLock(opts.rpcUrl, now);
  const liveLocks: Lock[] = [...sf.live.map(lockFromStreamflow), ...jl.live.map(lockFromVestingEscrow)];
  log(`live locks: Streamflow ${sf.live.length}, Jupiter Lock ${jl.live.length}`);

  const schedules = buildSchedules(liveLocks, now, HORIZON_DAYS);
  const mints = schedules.filter((s) => s.stillLocked > 0n).map((s) => s.mint);
  log(`tokens with locked supply: ${mints.length}; pricing them`);
  const markets = await cg.tokenMarkets(mints);

  const excludedIds = new Set<string>();
  for (const c of EXCLUDED_CATEGORIES) for (const id of await cg.categoryCoinIds(c)) excludedIds.add(id);

  // perp markets are context, not core data: if Coingecko's derivatives data fails,
  // the snapshot still builds and the field is left out, so no page claims a token
  // has no perp market when the truth is that the data never arrived
  let perps: Map<string, PerpSummary> | null = null;
  try {
    const { tickers, failed } = await cg.perpetualTickers();
    if (tickers.length > 0) perps = summarizePerps(tickers, nowUnix);
    log(`perps: ${tickers.length} markets, ${perps?.size ?? 0} coins with a live perpetual${failed ? `, ${failed} exchanges failed` : ""}`);
  } catch (err) {
    log(`perps: derivatives data unavailable: ${err instanceof Error ? err.message.slice(0, 120) : String(err)}`);
  }

  const rows: TokenRow[] = [];
  let excluded = 0;
  let excludedPriced = 0;
  const excludedMints = new Set<string>();
  for (const s of schedules) {
    const t = markets.get(s.mint);
    if (!t) continue;
    if (isExcluded(s.mint, t.coingeckoCoinId, excludedIds)) {
      excluded++;
      excludedMints.add(s.mint);
      if (t.priceUsd !== null) excludedPriced++;
      continue;
    }
    const m = computeMetrics(s, toMarket(t), nowUnix);
    rows.push({
      mint: s.mint,
      symbol: t.symbol,
      name: t.name,
      imageUrl: t.imageUrl,
      priceUsd: t.priceUsd,
      volume24hUsd: t.volume24hUsd,
      liquidityUsd: t.liquidityUsd,
      fdvUsd: t.fdvUsd,
      coingeckoCoinId: t.coingeckoCoinId,
      locks: s.locks,
      recipients: s.recipients,
      sources: s.sources,
      stillLocked: ui(s.stillLocked, t.decimals),
      next7d: ui(s.next7d, t.decimals),
      next30d: ui(s.next30d, t.decimals),
      next90d: ui(s.next90d, t.decimals),
      ...m,
      days: dayRows(s.days, t.decimals),
      ...(perps ? { perps: t.coingeckoCoinId ? (perps.get(t.coingeckoCoinId) ?? null) : null } : {}),
    });
  }
  rows.sort((a, b) => Number(b.reliable) - Number(a.reliable) || (b.next30dUsd ?? -1) - (a.next30dUsd ?? -1));
  const reliable = rows.filter((r) => r.reliable);
  log(`listed ${rows.length} priced tokens (${reliable.length} reliable), excluded ${excluded}`);

  // every file of this snapshot goes in a folder named by its time, and only
  // summary.json sits at the top, written last: a page can then never pair one
  // snapshot's figures with another's summary
  const out = join(opts.outDir, String(nowUnix));
  await rm(out, { recursive: true, force: true });
  await mkdir(join(out, "token"), { recursive: true });

  // per-token detail for every token with a price; tokens with no price at all
  // only count towards coverage
  const listed = new Map(rows.filter((r) => r.priceUsd !== null).map((r) => [r.mint, r]));
  const locksByMint = new Map<string, Lock[]>();
  // a wallet's locks in tokens without a page still belong in its lookup, with the
  // reason the market context is missing
  const others = new Map<string, OtherRecipientIndex>();
  const otherCounts = new Map<string, Map<string, number>>();
  for (const l of liveLocks) {
    if (!listed.has(l.mint)) {
      const byMint = otherCounts.get(l.recipient) ?? otherCounts.set(l.recipient, new Map()).get(l.recipient)!;
      byMint.set(l.mint, (byMint.get(l.mint) ?? 0) + 1);
      continue;
    }
    const list = locksByMint.get(l.mint);
    if (list) list.push(l);
    else locksByMint.set(l.mint, [l]);
  }
  for (const [wallet, byMint] of otherCounts) {
    const shardKey = wallet[0]!;
    const shard = others.get(shardKey) ?? others.set(shardKey, {}).get(shardKey)!;
    shard[wallet] = [...byMint]
      .map(([m, n]) => {
        const t = markets.get(m);
        const r = excludedMints.has(m) ? ("excluded" as const) : t ? ("no_price" as const) : ("no_market" as const);
        return { m, s: t?.symbol ?? null, r, n };
      })
      .sort((a, b) => b.n - a.n || (a.m < b.m ? -1 : 1));
  }
  const recipients = new Map<string, RecipientIndex>();
  for (const [mint, locks] of locksByMint) {
    const row = listed.get(mint)!;
    const decimals = markets.get(mint)!.decimals;
    const [year] = buildSchedules(locks, now, 365);
    const nextOf = (l: Lock): LockRow["nextRelease"] => {
      const t = l.nextReleaseAfter(now);
      return t === null ? null : { time: Number(t), amount: ui(l.unlocked(t) - l.unlocked(now), decimals) };
    };
    const lockRows: LockRow[] = locks
      .map((l) => ({
        source: l.source,
        id: l.id,
        recipient: l.recipient,
        funder: l.funder,
        total: ui(l.total, decimals),
        remaining: ui(l.total - l.unlocked(now), decimals),
        cliffTime: Number(l.cliffTime),
        cliffAmount: ui(l.cliffAmount, decimals),
        end: Number(l.end),
        nextRelease: nextOf(l),
      }))
      .sort((a, b) => b.remaining - a.remaining);
    const detail: TokenDetail = {
      token: row,
      locks: lockRows.slice(0, DETAIL_LOCK_LIMIT),
      locksTotal: lockRows.length,
      year: dayRows(year!.days, decimals),
    };
    await writeJson(join(out, "token", `${mint}.json`), detail);
    for (const l of locks) {
      const shardKey = l.recipient[0]!;
      const shard = recipients.get(shardKey) ?? recipients.set(shardKey, {}).get(shardKey)!;
      const list = (shard[l.recipient] ??= []);
      if (!list.includes(mint)) list.push(mint);
    }
  }

  const in30 = reliable.filter((r) => (r.next30dUsd ?? 0) > 0);
  const summary: SnapshotSummary = {
    version: SNAPSHOT_VERSION,
    generatedAt: new Date(nowUnix * 1000).toISOString(),
    asOfUnix: nowUnix,
    horizonDays: HORIZON_DAYS,
    sources: {
      streamflow: { program: STREAMFLOW_PROGRAM_ID, scanned: sf.scanned, live: sf.live.length, tokens: new Set(sf.live.map((s) => s.mint)).size },
      jupiterLock: { program: JUPITER_LOCK_PROGRAM_ID, scanned: jl.scanned, live: jl.live.length, tokens: new Set(jl.live.map((e) => e.mint)).size },
    },
    // only tokens with an actual current price, including excluded ones that have one
    coverage: { tokensWithLocks: mints.length, tokensPriced: listed.size + excludedPriced, tokensExcluded: excluded, tokensReliable: reliable.length },
    headline: {
      unlock30dUsd: in30.reduce((n, r) => n + (r.next30dUsd ?? 0), 0),
      tokensUnlocking30d: in30.length,
      tokensHeavy: reliable.filter((r) => r.pressure === "heavy").length,
      tokensNotable: reliable.filter((r) => r.pressure === "notable").length,
    },
    attribution: ATTRIBUTION,
    coingeckoCalls: 0,
  };

  await writeJson(join(out, "tokens.json"), reliable);
  const search: SearchEntry[] = [...listed.values()].map((r) => ({
    m: r.mint, s: r.symbol, n: r.name, r: r.reliable, v: r.reliable ? r.next30dUsd : null, p: r.pressure,
  }));
  await writeJson(join(out, "search.json"), search);
  await mkdir(join(out, "recipients"), { recursive: true });
  for (const [key, shard] of recipients) await writeJson(join(out, "recipients", `${key}.json`), shard);
  await mkdir(join(out, "others"), { recursive: true });
  for (const [key, shard] of others) await writeJson(join(out, "others", `${key}.json`), shard);

  if (opts.study !== false) {
    const streams = mergeStreams(sf.all, await scanStreamflowClosed(opts.rpcUrl));
    // a stream cancelled before its cliff never released the cliff
    const pastLocks: Lock[] = [
      ...streams.filter((s) => s.canceledAt === 0n || s.canceledAt >= s.cliff).map(lockFromStreamflow),
      // a cliff before the cancellation was released; one after it never was
      ...jl.all.filter((e) => e.cancelledAt === 0n || e.cancelledAt >= e.cliffTime).map(lockFromVestingEscrow),
    ];
    const study = await runStudy(pastLocks, now, cg, excludedIds, log);
    await writeJson(join(out, "study.json"), study);
  } else {
    // a calendar-only run keeps the last study; it carries its own build date
    const prev = await previousSnapshotDir(opts.outDir);
    if (prev) await copyFile(join(opts.outDir, prev, "study.json"), join(out, "study.json")).catch(() => undefined);
  }

  summary.coingeckoCalls = cg.calls;
  await writeJson(join(opts.outDir, "summary.json"), summary);
  await removeOldSnapshots(opts.outDir, String(nowUnix));
  log(`done: ${cg.calls} Coingecko calls, ${cg.cacheHits} served from cache`);
  return summary;
}

// The closed-stream scan runs after the open one, so a stream that closed in
// between comes back from both; keep one copy, the later closed state.
export function mergeStreams<T extends { id: string }>(open: T[], closed: T[]): T[] {
  const ids = new Set(closed.map((s) => s.id));
  return [...open.filter((s) => !ids.has(s.id)), ...closed];
}

// Events to measure are cliffs whose whole after-window has happened. Ordinary
// windows must stay clear of every known cliff, recent and future ones too: a cliff
// too new to measure still moves the price.
export function studyCliffs(locks: Lock[], now: bigint): { measurable: CliffEvent[]; known: Map<string, CliffEvent[]> } {
  const known = new Map<string, CliffEvent[]>();
  for (const e of cliffEvents(locks, 2n ** 63n)) (known.get(e.mint) ?? known.set(e.mint, []).get(e.mint)!).push(e);
  return { measurable: cliffEvents(locks, now - BigInt(STUDY.postDays + 1) * D), known };
}

async function runStudy(
  locks: Lock[],
  now: bigint,
  cg: CoingeckoData,
  excludedIds: ReadonlySet<string>,
  log: (msg: string) => void,
): Promise<StudyResult> {
  // only events whose whole after-window has already happened
  const { measurable: allCliffs, known: knownCliffs } = studyCliffs(locks, now);
  const eventMints = [...new Set(allCliffs.map((e) => e.mint))];
  log(`study: ${allCliffs.length} cliff days on ${eventMints.length} tokens`);

  const markets = await cg.tokenMarkets(eventMints, 24 * 3_600_000, true);
  const skipped: Record<string, number> = { no_market: 0, excluded: 0, missing_prices: 0, thin_trading: 0, too_small: 0 };

  // last second of yesterday (UTC): only complete daily candles, and a request
  // that stays identical all day so the history cache actually gets reused
  const historyEnd = Number((now / D) * D) - 1;
  const firstDay = benchmarkStartDay(allCliffs.map((c) => c.day));
  // SOL from Coingecko's aggregated coin history: the on-chain token endpoint
  // returns a single candle for wrapped SOL because its top pools are new
  const solBars = new Map<number, DayBar>(
    (await cg.coinDailyCloses("solana", (firstDay - STUDY.preDays - 2) * SECONDS_PER_DAY, historyEnd + 1)).map((p) => [
      p.day,
      { day: p.day, close: p.close, volumeUsd: 0 },
    ]),
  );
  log(`study: SOL benchmark has ${solBars.size} daily closes`);

  const measured: Omit<EventRow, "excess">[] = [];
  const placebo: StudyResult["placebo"] = [];
  const eventsByMint = new Map<string, typeof allCliffs>();
  let beforeSolana = 0;
  for (const e of allCliffs) {
    if (e.day < SOLANA_MAINNET_DAY) {
      beforeSolana++;
      continue;
    }
    (eventsByMint.get(e.mint) ?? eventsByMint.set(e.mint, []).get(e.mint)!).push(e);
  }

  let done = 0;
  const perMint = await mapLimit([...eventsByMint], 8, async ([mint, evs]) => {
    if (++done % 250 === 0) log(`study: ${done}/${eventsByMint.size} tokens`);
    const rows: Omit<EventRow, "excess">[] = [];
    const plac: StudyResult["placebo"] = [];
    const skips: Record<string, number> = {};
    const skip = (k: string, n = 1) => (skips[k] = (skips[k] ?? 0) + n);
    const t = markets.get(mint);
    if (!t) return { rows, plac, skips: (skip("no_market", evs.length), skips) };
    if (isExcluded(mint, t.coingeckoCoinId, excludedIds)) return { rows, plac, skips: (skip("excluded", evs.length), skips) };
    const supply = t.normalizedTotalSupply;
    const { kept: separate, underShare, overlapping } = selectStudyEvents(evs, t.decimals, supply, MIN_EVENT_SUPPLY_SHARE);
    const material = selectStudyEvents(knownCliffs.get(mint) ?? [], t.decimals, supply, MIN_EVENT_SUPPLY_SHARE).material;
    skip("under_1pct_of_supply", underShare);
    skip("overlaps_earlier_event", overlapping);
    if (separate.length === 0) return { rows, plac, skips };

    let bars: Map<number, DayBar>;
    // only the span these events need: a month before the first to two weeks after the last
    const from = (separate[0]!.day - STUDY.preDays - 1) * SECONDS_PER_DAY;
    // through today, so ordinary windows can come from after the events too
    const to = historyEnd;
    try {
      bars = barsByDay(await cg.dailyHistory(mint, from, to));
    } catch (err) {
      // one token's history failing after retries is reported, not fatal
      log(`study: history failed for ${mint}: ${err instanceof Error ? err.message.slice(0, 120) : String(err)}`);
      return { rows, plac, skips: (skip("history_error", separate.length), skips) };
    }
    for (const e of separate) {
      const r = windowReturns(e.day, bars, solBars);
      if (typeof r === "string") {
        skip(r);
        continue;
      }
      const amount = ui(e.amount, t.decimals);
      const valueUsd = amount * r.priceBefore;
      if (valueUsd < MIN_EVENT_USD) {
        skip("too_small");
        continue;
      }
      rows.push({
        mint, symbol: t.symbol, day: e.day, amount, valueUsd, daysOfVolume: valueUsd / r.medianPreVolumeUsd,
        locks: e.locks, pre: r.pre, post: r.post, full: r.full,
      });
    }
    if (rows.length > 0) {
      // ordinary days are those well away from any material cliff; releases under
      // 1% of supply count as ordinary market life, the same line that defines an event
      // a day joins the draw only if its window passes the same checks as an event
      const usable = new Map<number, WindowReturns>();
      const check = (d: number) => {
        const r = windowReturns(d, bars, solBars);
        if (typeof r !== "string") usable.set(d, r);
        return typeof r !== "string";
      };
      for (const d of placeboDays(mint, bars, material.map((e) => e.day), STUDY.placeboPerToken, check)) {
        const r = usable.get(d)!;
        plac.push({ mint, day: d, pre: r.pre, post: r.post, full: r.full });
      }
    }
    return { rows, plac, skips };
  });
  skipped.cliff_before_solana_mainnet = beforeSolana;
  for (const r of perMint) {
    measured.push(...r.rows);
    placebo.push(...r.plac);
    for (const [k, n] of Object.entries(r.skips)) skipped[k] = (skipped[k] ?? 0) + n;
  }
  placebo.sort((a, b) => (a.mint === b.mint ? a.day - b.day : a.mint < b.mint ? -1 : 1));

  // compare each event only with its own token's ordinary windows
  const excess = withinTokenExcess(measured, placebo);
  const out: EventRow[] = [];
  measured.forEach((e, i) => {
    const x = excess[i];
    if (x) out.push({ ...e, excess: x });
  });
  skipped.no_ordinary_window = measured.length - out.length;

  type K = "pre" | "post" | "full";
  const matchedTokens = new Set(out.map((e) => e.mint));
  const ordinary = placebo.filter((p) => matchedTokens.has(p.mint));
  // intervals resample whole tokens: windows from one token are not independent
  const sumOf = (rows: { mint: string; pre: number; post: number; full: number }[], k: K, seed: number) =>
    summarize(rows.map((r) => r[k]), seed, rows.map((r) => r.mint));
  const gapOf = (events: EventRow[], k: K, seed: number) => {
    const g = withinTokenGap(
      events.map((e) => ({ mint: e.mint, value: e[k] })),
      ordinary.map((p) => ({ mint: p.mint, value: p[k] })),
      seed,
    );
    return { gap: g.gap, ci: g.ci };
  };
  const seed = seedFrom("overhang-study");
  return {
    generatedAt: new Date(Number(now) * 1000).toISOString(),
    params: { ...STUDY, minEventUsd: MIN_EVENT_USD, minEventSupplyShare: MIN_EVENT_SUPPLY_SHARE },
    candidates: allCliffs.length,
    skipped,
    events: out.sort((a, b) => b.day - a.day),
    placebo: ordinary,
    summary: {
      events: { pre: sumOf(out, "pre", seed), post: sumOf(out, "post", seed + 1), full: sumOf(out, "full", seed + 2) },
      placebo: { pre: sumOf(ordinary, "pre", seed + 3), post: sumOf(ordinary, "post", seed + 4), full: sumOf(ordinary, "full", seed + 5) },
      gap: { pre: gapOf(out, "pre", seed + 6), post: gapOf(out, "post", seed + 7), full: gapOf(out, "full", seed + 8) },
      tokens: matchedTokens.size,
      bySize: SIZE_BUCKETS.map((b, i) => ({
        ...b,
        full: (() => {
          const rows = out.filter((e) => e.daysOfVolume >= b.minDays && (b.maxDays === null || e.daysOfVolume < b.maxDays));
          const s = summarize(rows.map((e) => e.excess.full));
          const g = gapOf(rows, "full", seed + 10 + i);
          return { ...s, median: g.gap, ci: g.ci };
        })(),
      })),
    },
  };
}

function barsByDay(candles: { t: number; close: number; volumeUsd: number }[]): Map<number, DayBar> {
  const m = new Map<number, DayBar>();
  for (const c of candles) {
    const day = Math.floor(c.t / SECONDS_PER_DAY);
    m.set(day, { day, close: c.close, volumeUsd: c.volumeUsd });
  }
  return m;
}
