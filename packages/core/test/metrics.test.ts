import { describe, expect, it } from "vitest";
import { type MarketSnapshot, NATIVE_SOL_MINT, computeMetrics, isExcluded, pressureOf } from "../src/metrics.ts";
import type { TokenSchedule } from "../src/schedule.ts";

const NOW = 1_797_000_000;

const schedule = (over: Partial<TokenSchedule> = {}): TokenSchedule => ({
  mint: "MINT", locks: 3, recipients: 2, sources: ["streamflow"],
  stillLocked: 10_000_000_000n, // 10,000 tokens at 6 decimals
  next7d: 1_000_000_000n, next30d: 2_000_000_000n, next90d: 4_000_000_000n,
  days: [
    { day: 20_800, cliff: 0n, linear: 5_000_000n, locks: 1 },
    { day: 20_805, cliff: 1_500_000_000n, linear: 0n, locks: 2 },
  ],
  ...over,
});

const market = (over: Partial<MarketSnapshot> = {}): MarketSnapshot => ({
  symbol: "TKN", name: "Token", decimals: 6, priceUsd: 2, volume24hUsd: 1_000, liquidityUsd: 20_000,
  fdvUsd: 2_000_000, totalSupply: 1_000_000, coingeckoCoinId: "tkn", lastTradeAt: new Date((NOW - 60) * 1000).toISOString(),
  ...over,
});

describe("computeMetrics", () => {
  it("converts raw amounts with the token's decimals and prices them", () => {
    const m = computeMetrics(schedule(), market(), NOW);
    expect(m.stillLockedUsd).toBe(20_000);
    expect(m.next7dUsd).toBe(2_000);
    expect(m.next30dUsd).toBe(4_000);
    expect(m.next90dUsd).toBe(8_000);
  });

  it("expresses the next 30 days against volume, liquidity and supply", () => {
    const m = computeMetrics(schedule(), market(), NOW);
    expect(m.daysOfVolume30).toBe(4);
    expect(m.liquidityShare30).toBe(0.2);
    expect(m.supplyShare30).toBe(2_000 / 1_000_000);
    expect(m.pressure).toBe("notable");
    expect(m.reliable).toBe(true);
  });

  it("reports the first cliff in the window, in tokens, dollars and days of volume", () => {
    expect(computeMetrics(schedule(), market(), NOW).nextCliff).toEqual({ day: 20_805, amount: 1_500, usd: 3_000, daysOfVolume: 3 });
    expect(computeMetrics(schedule({ days: [] }), market(), NOW).nextCliff).toBeNull();
  });

  it("refuses to price a token without a price and never ranks it", () => {
    const m = computeMetrics(schedule(), market({ priceUsd: null }), NOW);
    expect(m.next30dUsd).toBeNull();
    expect(m.daysOfVolume30).toBeNull();
    expect(m.flags).toContain("no_price");
    expect(m.reliable).toBe(false);
    expect(m.pressure).toBeNull();
  });

  it("flags thin markets and stale prices", () => {
    expect(computeMetrics(schedule(), market({ liquidityUsd: 9_999 }), NOW).flags).toEqual(["thin_market"]);
    expect(computeMetrics(schedule(), market({ volume24hUsd: 999 }), NOW).flags).toEqual(["thin_market"]);
    const old = new Date((NOW - 8 * 86_400) * 1000).toISOString();
    expect(computeMetrics(schedule(), market({ lastTradeAt: old }), NOW).flags).toEqual(["stale_price"]);
  });

  it("catches a locked value larger than the whole token, which means bad price or decimals", () => {
    const m = computeMetrics(schedule(), market({ fdvUsd: 1_000 }), NOW);
    expect(m.flags).toContain("value_exceeds_fdv");
    expect(m.reliable).toBe(false);
  });

  it("flags a paper price when pools hold under a thousandth of the token's paper value", () => {
    expect(computeMetrics(schedule(), market({ fdvUsd: 20_000_001, liquidityUsd: 20_000 }), NOW).flags).toEqual(["paper_price"]);
    expect(computeMetrics(schedule(), market({ fdvUsd: 20_000_000, liquidityUsd: 20_000 }), NOW).flags).toEqual([]);
  });

  it("does not divide by zero volume or liquidity", () => {
    const m = computeMetrics(schedule(), market({ volume24hUsd: 0, liquidityUsd: 0 }), NOW);
    expect(m.daysOfVolume30).toBeNull();
    expect(m.liquidityShare30).toBeNull();
  });
});

describe("pressureOf", () => {
  it("uses the stated thresholds exactly", () => {
    expect(pressureOf(5, 0)).toBe("heavy");
    expect(pressureOf(0, 0.5)).toBe("heavy");
    expect(pressureOf(4.99, 0.49)).toBe("notable");
    expect(pressureOf(1, 0)).toBe("notable");
    expect(pressureOf(0, 0.1)).toBe("notable");
    expect(pressureOf(0.99, 0.099)).toBe("light");
    expect(pressureOf(null, null)).toBeNull();
  });
});

describe("isExcluded", () => {
  it("drops native SOL and anything in an excluded Coingecko category", () => {
    const ex = new Set(["usd-coin", "jito-staked-sol"]);
    expect(isExcluded(NATIVE_SOL_MINT, null, ex)).toBe(true);
    expect(isExcluded("X", "usd-coin", ex)).toBe(true);
    expect(isExcluded("X", "kamino", ex)).toBe(false);
    expect(isExcluded("X", null, ex)).toBe(false);
  });
});
