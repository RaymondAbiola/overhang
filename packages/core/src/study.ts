import type { Lock } from "./schedule.ts";
import { SECONDS_PER_DAY } from "./time.ts";

// Event study: how a token moved, against SOL, around past cliff unlocks read
// from chain, compared with the same tokens on ordinary days.

export interface CliffEvent {
  mint: string;
  // UTC day of the cliff
  day: number;
  // raw units released by cliffs that day
  amount: bigint;
  locks: number;
}

export interface DayBar {
  day: number;
  close: number;
  volumeUsd: number;
}

export const STUDY = {
  // a cliff counts when it releases at least this share of its lock at once
  minCliffShare: 0.1,
  preDays: 30,
  postDays: 14,
  // events closer together than this on the same token overlap; the first is kept
  minGapDays: 45,
  // the token must have traded on most days before the event, with real volume
  minTradedPreDays: 20,
  minMedianPreVolumeUsd: 5_000,
  placeboPerToken: 10,
  bootstrapSamples: 2_000,
  // fewer tokens than this and a bootstrap interval says more than the data can
  minIntervalTokens: 10,
} as const;

export function cliffEvents(locks: Lock[], beforeUnix: bigint): CliffEvent[] {
  const byKey = new Map<string, CliffEvent>();
  const D = BigInt(SECONDS_PER_DAY);
  for (const l of locks) {
    if (l.cliffAmount <= 0n || l.total <= 0n || l.cliffTime <= 0n || l.cliffTime >= beforeUnix) continue;
    // tenths, in integers, to avoid floating point on raw amounts
    if (l.cliffAmount * 10n < l.total * BigInt(Math.round(STUDY.minCliffShare * 10))) continue;
    const day = Number(l.cliffTime / D);
    const key = `${l.mint}:${day}`;
    const e = byKey.get(key) ?? { mint: l.mint, day, amount: 0n, locks: 0 };
    e.amount += l.cliffAmount;
    e.locks += 1;
    byKey.set(key, e);
  }
  return [...byKey.values()].sort((a, b) => (a.mint === b.mint ? a.day - b.day : a.mint < b.mint ? -1 : 1));
}

// Keeps the first event of any run of events closer than minGapDays on one token.
export function dropOverlapping(events: CliffEvent[], gap: number = STUDY.minGapDays): CliffEvent[] {
  const out: CliffEvent[] = [];
  const last = new Map<string, number>();
  for (const e of [...events].sort((a, b) => a.day - b.day)) {
    const prev = last.get(e.mint);
    if (prev !== undefined && e.day - prev < gap) continue;
    out.push(e);
    last.set(e.mint, e.day);
  }
  return out;
}

// Picks the events a study should measure for one token: cliffs releasing at
// least `minSupplyShare` of total supply, then the first of any overlapping run.
// Materiality comes first so a small cliff cannot knock out a large one weeks later.
// Spacing comes before any price check on purpose: a material cliff we cannot price
// still released supply, and a later event's window would contain it.
export function selectStudyEvents(
  events: CliffEvent[],
  decimals: number,
  totalSupply: number | null,
  minSupplyShare: number,
): { kept: CliffEvent[]; material: CliffEvent[]; underShare: number; overlapping: number } {
  const material = events.filter(
    (e) => totalSupply !== null && totalSupply > 0 && Number(e.amount) / 10 ** decimals / totalSupply >= minSupplyShare,
  );
  const kept = dropOverlapping(material);
  return { kept, material, underShare: events.length - material.length, overlapping: material.length - kept.length };
}

export interface WindowReturns {
  // log returns of the token minus log returns of SOL over the same days
  pre: number; // close(day-30) -> close(day-1)
  post: number; // close(day-1) -> close(day+14)
  full: number; // close(day-30) -> close(day+14)
  medianPreVolumeUsd: number;
  priceBefore: number;
}

export type Skip = "missing_prices" | "thin_trading";

export function windowReturns(day: number, token: Map<number, DayBar>, sol: Map<number, DayBar>): WindowReturns | Skip {
  // exactly preDays daily moves before (close of day-31 to close of day-1) and
  // postDays after (close of day-1 to close of day+13, covering the cliff day itself)
  const a = day - STUDY.preDays - 1, b = day - 1, c = day + STUDY.postDays - 1;
  const ta = token.get(a), tb = token.get(b), tc = token.get(c);
  const sa = sol.get(a), sb = sol.get(b), sc = sol.get(c);
  if (!ta || !tb || !tc || !sa || !sb || !sc) return "missing_prices";
  if ([ta, tb, tc, sa, sb, sc].some((x) => !(x.close > 0))) return "missing_prices";

  // volume over the 30 days before; close(day-31) is only the return's starting point
  const vols: number[] = [];
  for (let d = a + 1; d <= b; d++) {
    const bar = token.get(d);
    if (bar && bar.volumeUsd > 0) vols.push(bar.volumeUsd);
  }
  const medVol = median(vols.length ? vols : [0]);
  if (vols.length < STUDY.minTradedPreDays || medVol < STUDY.minMedianPreVolumeUsd) return "thin_trading";

  const lr = (x: number, y: number) => Math.log(y / x);
  return {
    pre: lr(ta.close, tb.close) - lr(sa.close, sb.close),
    post: lr(tb.close, tc.close) - lr(sb.close, sc.close),
    full: lr(ta.close, tc.close) - lr(sa.close, sc.close),
    medianPreVolumeUsd: medVol,
    priceBefore: tb.close,
  };
}

export function median(xs: number[]): number {
  if (xs.length === 0) return Number.NaN;
  const s = [...xs].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

// Small seeded PRNG so every published interval can be reproduced exactly.
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function seedFrom(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export interface Summary {
  n: number;
  median: number;
  mean: number;
  shareNegative: number;
  // 95% bootstrap interval of the median
  ci: [number, number];
}

const NO_CI: [number, number] = [Number.NaN, Number.NaN];

function percentileCi(meds: number[]): [number, number] {
  meds.sort((a, b) => a - b);
  return [meds[Math.floor(0.025 * meds.length)]!, meds[Math.floor(0.975 * meds.length)]!];
}

const pickFrom = <T>(xs: T[], rnd: () => number): T[] => xs.map(() => xs[Math.floor(rnd() * xs.length)]!);

function groupBy<T>(xs: T[], key: (x: T) => string): T[][] {
  const m = new Map<string, T[]>();
  for (const x of xs) (m.get(key(x)) ?? m.set(key(x), []).get(key(x))!).push(x);
  return [...m.values()];
}

// With `groups` (one label per value, e.g. the token), the bootstrap resamples whole
// groups, because windows from one token move together and are not independent draws.
export function summarize(xs: number[], seed = 1, groups?: string[]): Summary {
  if (xs.length === 0) return { n: 0, median: Number.NaN, mean: Number.NaN, shareNegative: Number.NaN, ci: NO_CI };
  const rnd = mulberry32(seed);
  const clusters = groups ? groupBy(xs.map((x, i) => ({ x, g: groups[i]! })), (v) => v.g).map((c) => c.map((v) => v.x)) : xs.map((x) => [x]);
  let ci = NO_CI;
  if (!groups || clusters.length >= STUDY.minIntervalTokens) {
    const meds: number[] = [];
    for (let i = 0; i < STUDY.bootstrapSamples; i++) meds.push(median(pickFrom(clusters, rnd).flat()));
    ci = percentileCi(meds);
  }
  return {
    n: xs.length,
    median: median(xs),
    mean: xs.reduce((s, x) => s + x, 0) / xs.length,
    shareNegative: xs.filter((x) => x < 0).length / xs.length,
    ci,
  };
}

// Difference of medians (events minus placebo) with a bootstrap interval that
// resamples both groups, so "unlocks are worse than ordinary days" can be judged.
export function medianGap(events: number[], placebo: number[], seed = 1): { gap: number; ci: [number, number] } {
  if (!events.length || !placebo.length) return { gap: Number.NaN, ci: [Number.NaN, Number.NaN] };
  const rnd = mulberry32(seed);
  const gaps: number[] = [];
  for (let i = 0; i < STUDY.bootstrapSamples; i++) {
    const e = events.map(() => events[Math.floor(rnd() * events.length)]!);
    const p = placebo.map(() => placebo[Math.floor(rnd() * placebo.length)]!);
    gaps.push(median(e) - median(p));
  }
  return { gap: median(events) - median(placebo), ci: percentileCi(gaps) };
}

// Up to `count` ordinary days for the same token: full window available, well away
// from any of its cliffs and from each other, so the placebo sees the token's normal drift.
// `usable` must hold the same bar an event has to pass (prices, trading); it is checked
// before the random spacing, so a rejected day never blocks a usable one nearby.
export function placeboDays(
  mint: string,
  token: Map<number, DayBar>,
  cliffDays: number[],
  count: number = STUDY.placeboPerToken,
  usable: (day: number) => boolean = () => true,
): number[] {
  const days = [...token.keys()].sort((a, b) => a - b);
  const candidates = days.filter(
    (d) =>
      token.has(d - STUDY.preDays - 1) && token.has(d - 1) && token.has(d + STUDY.postDays - 1) &&
      cliffDays.every((c) => Math.abs(c - d) >= STUDY.minGapDays) &&
      usable(d),
  );
  const rnd = mulberry32(seedFrom(mint));
  const picked: number[] = [];
  const pool = [...candidates];
  while (picked.length < count && pool.length) {
    const i = Math.floor(rnd() * pool.length);
    const d = pool.splice(i, 1)[0]!;
    if (picked.every((p) => Math.abs(p - d) >= STUDY.minGapDays)) picked.push(d);
  }
  return picked.sort((a, b) => a - b);
}

export interface Excess {
  pre: number;
  post: number;
  full: number;
}

// The fair comparison: each event against the median of its own token's ordinary
// windows. Pooling all events against all ordinary windows mixes token populations
// (young tokens rarely have ordinary windows), which biases the difference.
// Events whose token has no ordinary window get null and are left out of summaries.
export function withinTokenExcess(
  events: { mint: string; pre: number; post: number; full: number }[],
  placebo: { mint: string; pre: number; post: number; full: number }[],
): (Excess | null)[] {
  const byMint = new Map<string, { pre: number[]; post: number[]; full: number[] }>();
  for (const p of placebo) {
    const g = byMint.get(p.mint) ?? byMint.set(p.mint, { pre: [], post: [], full: [] }).get(p.mint)!;
    g.pre.push(p.pre);
    g.post.push(p.post);
    g.full.push(p.full);
  }
  return events.map((e) => {
    const g = byMint.get(e.mint);
    if (!g) return null;
    return { pre: e.pre - median(g.pre), post: e.post - median(g.post), full: e.full - median(g.full) };
  });
}

export const asPercent = (logReturn: number) => Math.expm1(logReturn);

// Median of the within-token excess, with an interval from a two-stage bootstrap:
// resample tokens, then within each token resample its ordinary windows (so the
// baseline is re-estimated, not taken as known) and its events. Events of one token
// share a baseline, so they move together; resampling tokens keeps that.
// Below `minIntervalTokens` tokens the interval is left out rather than overstated.
export function withinTokenGap(
  events: { mint: string; value: number }[],
  placebo: { mint: string; value: number }[],
  seed = 1,
): { gap: number; ci: [number, number]; tokens: number } {
  const base = new Map(groupBy(placebo, (p) => p.mint).map((g) => [g[0]!.mint, g.map((p) => p.value)]));
  const tokens = groupBy(events.filter((e) => base.has(e.mint)), (e) => e.mint).map((g) => ({
    events: g.map((e) => e.value),
    ordinary: base.get(g[0]!.mint)!,
  }));
  if (tokens.length === 0) return { gap: Number.NaN, ci: NO_CI, tokens: 0 };
  const gap = median(tokens.flatMap((t) => t.events.map((v) => v - median(t.ordinary))));
  if (tokens.length < STUDY.minIntervalTokens) return { gap, ci: NO_CI, tokens: tokens.length };
  const rnd = mulberry32(seed);
  const meds: number[] = [];
  for (let i = 0; i < STUDY.bootstrapSamples; i++) {
    const xs: number[] = [];
    for (const t of pickFrom(tokens, rnd)) {
      const b = median(pickFrom(t.ordinary, rnd));
      for (const v of pickFrom(t.events, rnd)) xs.push(v - b);
    }
    meds.push(median(xs));
  }
  return { gap, ci: percentileCi(meds), tokens: tokens.length };
}
