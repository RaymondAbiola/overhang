import type { TokenSchedule } from "./schedule.ts";
import { SECONDS_PER_DAY } from "./time.ts";

// What the indexer knows about a token's market, from Coingecko.
export interface MarketSnapshot {
  symbol: string;
  name: string;
  decimals: number;
  priceUsd: number | null;
  volume24hUsd: number;
  liquidityUsd: number;
  fdvUsd: number | null;
  // decimal-adjusted total supply (Coingecko normalized_total_supply)
  totalSupply: number | null;
  coingeckoCoinId: string | null;
  lastTradeAt: string | null;
}

export type Pressure = "heavy" | "notable" | "light";
export type Flag = "no_price" | "thin_market" | "stale_price" | "value_exceeds_fdv" | "paper_price";

export interface TokenMetrics {
  stillLockedUsd: number | null;
  next7dUsd: number | null;
  next30dUsd: number | null;
  next90dUsd: number | null;
  // next 30 days of unlocks divided by one day of trading volume
  daysOfVolume30: number | null;
  // next 30 days of unlocks divided by the liquidity in all the token's pools
  liquidityShare30: number | null;
  // next 30 days of unlocks as a share of total supply
  supplyShare30: number | null;
  nextCliff: { day: number; amount: number; usd: number | null; daysOfVolume: number | null } | null;
  pressure: Pressure | null;
  flags: Flag[];
  // safe to rank, chart and quote as a headline number
  reliable: boolean;
}

// Thresholds are deliberately simple so the UI can state them in one sentence.
export const THIN_LIQUIDITY_USD = 10_000;
export const THIN_VOLUME_USD = 1_000;
export const STALE_AFTER_DAYS = 7;
// When a token's pools hold less than 1/1000 of its paper value (FDV), its price
// is not something a holder could sell at, so dollar figures built on it are not shown as fact.
export const PAPER_PRICE_RATIO = 1_000;

export function pressureOf(daysOfVolume: number | null, liquidityShare: number | null): Pressure | null {
  if (daysOfVolume === null && liquidityShare === null) return null;
  const dv = daysOfVolume ?? 0;
  const ls = liquidityShare ?? 0;
  if (dv >= 5 || ls >= 0.5) return "heavy";
  if (dv >= 1 || ls >= 0.1) return "notable";
  return "light";
}

export function computeMetrics(s: TokenSchedule, m: MarketSnapshot, nowUnix: number): TokenMetrics {
  const scale = 10 ** m.decimals;
  const units = (raw: bigint) => Number(raw) / scale;
  const usd = (raw: bigint) => (m.priceUsd === null ? null : units(raw) * m.priceUsd);
  const ratio = (a: number | null, b: number) => (a === null || b <= 0 ? null : a / b);

  const next30dUsd = usd(s.next30d);
  const stillLockedUsd = usd(s.stillLocked);

  const cliffDay = s.days.find((d) => d.cliff > 0n);
  const nextCliff = cliffDay
    ? {
        day: cliffDay.day,
        amount: units(cliffDay.cliff),
        usd: usd(cliffDay.cliff),
        daysOfVolume: ratio(usd(cliffDay.cliff), m.volume24hUsd),
      }
    : null;

  const flags: Flag[] = [];
  if (m.priceUsd === null) flags.push("no_price");
  if (m.liquidityUsd < THIN_LIQUIDITY_USD || m.volume24hUsd < THIN_VOLUME_USD) flags.push("thin_market");
  if (m.lastTradeAt !== null) {
    const age = nowUnix - Date.parse(m.lastTradeAt) / 1000;
    if (age > STALE_AFTER_DAYS * SECONDS_PER_DAY) flags.push("stale_price");
  }
  // locked tokens can never be worth more than the whole supply; if they are,
  // the price or decimals are wrong and the number must not be shown as fact
  if (stillLockedUsd !== null && m.fdvUsd !== null && m.fdvUsd > 0 && stillLockedUsd > m.fdvUsd * 1.01) {
    flags.push("value_exceeds_fdv");
  }

  if (m.fdvUsd !== null && m.liquidityUsd > 0 && m.fdvUsd / m.liquidityUsd > PAPER_PRICE_RATIO) {
    flags.push("paper_price");
  }

  const daysOfVolume30 = ratio(next30dUsd, m.volume24hUsd);
  const liquidityShare30 = ratio(next30dUsd, m.liquidityUsd);
  const reliable = flags.length === 0;

  return {
    stillLockedUsd,
    next7dUsd: usd(s.next7d),
    next30dUsd,
    next90dUsd: usd(s.next90d),
    daysOfVolume30,
    liquidityShare30,
    supplyShare30: m.totalSupply && m.totalSupply > 0 ? units(s.next30d) / m.totalSupply : null,
    nextCliff,
    pressure: reliable ? pressureOf(daysOfVolume30, liquidityShare30) : null,
    flags,
    reliable,
  };
}

// Locks of stablecoins, staked SOL, wrapped and bridged assets are payments or
// treasury moves, not new supply of a token reaching its market.
export const EXCLUDED_CATEGORIES = ["stablecoins", "liquid-staking-tokens", "wrapped-tokens", "bridged-tokens"] as const;
export const NATIVE_SOL_MINT = "So11111111111111111111111111111111111111112";

export function isExcluded(mint: string, coinId: string | null, excludedCoinIds: ReadonlySet<string>): boolean {
  return mint === NATIVE_SOL_MINT || (coinId !== null && excludedCoinIds.has(coinId));
}
