// The files the indexer writes and the website reads. Amounts are in whole
// tokens (decimals applied) as numbers; raw base units stay in the indexer.
import type { PerpSummary } from "./perps.ts";
import type { Flag, Pressure } from "./metrics.ts";
import type { LockSource } from "./schedule.ts";
import type { Excess, Summary } from "./study.ts";

export const SNAPSHOT_VERSION = 1;

export const ATTRIBUTION = {
  text: "Powered by Coingecko API",
  url: "https://www.coingecko.com/en/api/?utm_source=overhang&utm_medium=referral",
} as const;

export interface SourceStats {
  program: string;
  scanned: number;
  live: number;
  tokens: number;
}

// summary.json
export interface SnapshotSummary {
  version: typeof SNAPSHOT_VERSION;
  generatedAt: string;
  asOfUnix: number;
  horizonDays: number;
  sources: { streamflow: SourceStats; jupiterLock: SourceStats };
  coverage: {
    tokensWithLocks: number;
    tokensPriced: number;
    tokensExcluded: number;
    tokensReliable: number;
  };
  headline: {
    // reliable tokens only
    unlock30dUsd: number;
    tokensUnlocking30d: number;
    tokensHeavy: number;
    tokensNotable: number;
  };
  attribution: typeof ATTRIBUTION;
  coingeckoCalls: number;
}

export interface DayRow {
  day: number;
  cliff: number;
  linear: number;
  locks: number;
}

// tokens.json is TokenRow[]
export interface TokenRow {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  priceUsd: number | null;
  volume24hUsd: number;
  liquidityUsd: number;
  fdvUsd: number | null;
  coingeckoCoinId: string | null;
  locks: number;
  recipients: number;
  sources: LockSource[];
  stillLocked: number;
  next7d: number;
  next30d: number;
  next90d: number;
  stillLockedUsd: number | null;
  next7dUsd: number | null;
  next30dUsd: number | null;
  next90dUsd: number | null;
  daysOfVolume30: number | null;
  liquidityShare30: number | null;
  supplyShare30: number | null;
  nextCliff: { day: number; amount: number; usd: number | null; daysOfVolume: number | null } | null;
  pressure: Pressure | null;
  flags: Flag[];
  reliable: boolean;
  days: DayRow[];
  // perpetual futures markets matched by Coingecko coin ID; null when the token has
  // no coin ID or no live market, absent in snapshots made before this field existed
  perps?: PerpSummary | null;
}

export interface LockRow {
  source: LockSource;
  id: string;
  recipient: string;
  funder: string;
  total: number;
  remaining: number;
  cliffTime: number;
  cliffAmount: number;
  end: number;
  // the next moment this lock releases anything, and how much it releases then
  nextRelease: { time: number; amount: number } | null;
}

// token/<mint>.json
export interface TokenDetail {
  token: TokenRow;
  // the largest locks by remaining amount, at most DETAIL_LOCK_LIMIT
  locks: LockRow[];
  locksTotal: number;
  // releases per day for a full year from asOf
  year: DayRow[];
}

export interface EventRow {
  mint: string;
  symbol: string;
  day: number;
  amount: number;
  valueUsd: number;
  daysOfVolume: number;
  locks: number;
  pre: number;
  post: number;
  full: number;
  // the event minus the median of the same token's ordinary windows
  excess: Excess;
}

export interface StudyResult {
  generatedAt: string;
  params: Record<string, number>;
  candidates: number;
  skipped: Record<string, number>;
  events: EventRow[];
  placebo: { mint: string; day: number; pre: number; post: number; full: number }[];
  summary: {
    events: { pre: Summary; post: Summary; full: Summary };
    placebo: { pre: Summary; post: Summary; full: Summary };
    // median within-token difference (event minus its own token's ordinary windows), with a 95% interval
    gap: { pre: { gap: number; ci: [number, number] }; post: { gap: number; ci: [number, number] }; full: { gap: number; ci: [number, number] } };
    tokens: number;
    bySize: { label: string; minDays: number; maxDays: number | null; full: Summary }[];
  };
}

export const DETAIL_LOCK_LIMIT = 250;

// search.json: every token with a price, compact, for lookup
export interface SearchEntry {
  m: string; // mint
  s: string; // symbol
  n: string; // name
  r: boolean; // reliable
  v: number | null; // next 30 days in USD
  p: Pressure | null;
}

// recipients/<first character>.json: recipient wallet -> mints it has locks for.
// Split by the address's first character so a wallet lookup loads one small file.
export type RecipientIndex = Record<string, string[]>;

// others/<first character>.json: locks a wallet receives in tokens that have no
// token page, with the reason market context is missing.
// not_in_sample: the token has a page in the full snapshot but not in the committed sample
export type OtherLockReason = "no_market" | "no_price" | "excluded" | "not_in_sample";
// n is the wallet's lock count in that token, null when the sample cannot tell
export type OtherRecipientIndex = Record<string, { m: string; s: string | null; r: OtherLockReason; n: number | null }[]>;
