import type { DayRow, TokenRow } from "@overhang/core";
import { describe, expect, it } from "vitest";
import { dailyReleases, largestReleaseDays } from "./timeline-data";

const day = (value: number, cliff = 0, linear = 0): DayRow => ({
  day: value,
  cliff,
  linear,
  locks: 1,
});
const token = (
  mint: string,
  days: DayRow[],
  overrides: Partial<TokenRow> = {},
): TokenRow =>
  ({
    mint,
    reliable: true,
    flags: [],
    priceUsd: 2,
    volume24hUsd: 1_000,
    liquidityUsd: 10_000,
    next7d: 1_000,
    next30d: 1_000,
    next90d: 1_000,
    next7dUsd: 2_000,
    next30dUsd: 2_000,
    next90dUsd: 2_000,
    days,
    ...overrides,
  }) as TokenRow;

describe("the daily home timeline", () => {
  it("prices daily cliff and gradual amounts independently of rolling headline totals", () => {
    const input = [
      token("a", [day(100, 100, 50)], { next30dUsd: 999_999 }),
      token("b", [day(100, 10, 20)], { priceUsd: 3 }),
    ];
    const original = structuredClone(input);
    const result = dailyReleases(input, 100, 30);
    expect(result[0]).toMatchObject({
      day: 100,
      cliffUsd: 230,
      gradualUsd: 160,
      usd: 390,
    });
    expect(result[0]?.tokens.map((row) => row.token.mint)).toEqual(["a", "b"]);
    expect(result[0]?.tokens[0]).toMatchObject({
      cliff: 100,
      gradual: 50,
      cliffUsd: 200,
      gradualUsd: 100,
      usd: 300,
    });
    expect(input).toEqual(original);
  });

  it("excludes unreliable, flagged and unusably priced tokens even with very large releases", () => {
    const input = [
      token("valid", [day(100, 1)]),
      token("unreliable", [day(100, 1e10)], { reliable: false }),
      token("flagged", [day(100, 1e10)], { flags: ["paper_price"] }),
      ...[null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY].map(
        (priceUsd, index) =>
          token(`bad-price-${index}`, [day(100, 1e10)], { priceUsd }),
      ),
    ];
    const result = dailyReleases(input, 100, 30);
    expect(result[0]?.usd).toBe(2);
    expect(result[0]?.tokens.map((row) => row.token.mint)).toEqual(["valid"]);
    expect(largestReleaseDays(result).map((row) => row.day)).toEqual([100]);
  });

  it("fills every UTC date and excludes past and end-boundary dates in all windows", () => {
    for (const horizon of [7, 30, 90] as const) {
      const result = dailyReleases(
        [
          token("a", [
            day(99, 10),
            day(100, 1),
            day(100 + horizon - 1, 2),
            day(100 + horizon, 100),
          ]),
        ],
        100,
        horizon,
      );
      expect(result).toHaveLength(horizon);
      expect(result[0]?.usd).toBe(2);
      expect(result.at(-1)?.day).toBe(100 + horizon - 1);
      expect(result.at(-1)?.usd).toBe(4);
      expect(result[1]).toMatchObject({
        day: 101,
        usd: 0,
        cliffUsd: 0,
        gradualUsd: 0,
        tokens: [],
      });
      expect(result.reduce((sum, row) => sum + row.usd, 0)).toBe(6);
    }
  });

  it("keeps small and gradual-only releases rather than applying the calendar's cliff threshold", () => {
    const result = dailyReleases(
      [token("a", [day(100, 0, 0.25), day(101, 0.5), day(102)])],
      100,
      7,
    );
    expect(result[0]).toMatchObject({ cliffUsd: 0, gradualUsd: 0.5, usd: 0.5 });
    expect(result[1]).toMatchObject({ cliffUsd: 1, gradualUsd: 0, usd: 1 });
    expect(result[2]?.tokens).toEqual([]);
  });

  it("merges a token's same-day contributions, counts it once and breaks equal token values by mint", () => {
    const result = dailyReleases(
      [token("b", [day(100, 10)]), token("a", [day(100, 5), day(100, 0, 5)])],
      100,
      7,
    );
    expect(result[0]?.tokens.map((row) => row.token.mint)).toEqual(["a", "b"]);
    expect(result[0]?.tokens).toHaveLength(2);
    expect(result[0]).toMatchObject({ cliffUsd: 30, gradualUsd: 10, usd: 40 });
  });

  it("matches the selected window's pressure filter without using the largest day as a pressure score", () => {
    const input = [
      token("seven-heavy", [day(100, 10)], {
        next7dUsd: 5_000,
        next30dUsd: 100,
        liquidityUsd: 100_000,
      }),
      token("thirty-heavy", [day(101, 10)], {
        next7dUsd: 100,
        next30dUsd: 5_000,
        liquidityUsd: 100_000,
      }),
    ];
    expect(
      dailyReleases(input, 100, 7, "heavy").flatMap((row) =>
        row.tokens.map((entry) => entry.token.mint),
      ),
    ).toEqual(["seven-heavy"]);
    expect(
      dailyReleases(input, 100, 30, "heavy").flatMap((row) =>
        row.tokens.map((entry) => entry.token.mint),
      ),
    ).toEqual(["thirty-heavy"]);
  });

  it("does not price negative, nonfinite, overflowing or invalid-date schedule entries", () => {
    const input = [
      token("a", [
        day(100, -1, 10),
        day(101, Number.NaN),
        day(102, 1, Number.POSITIVE_INFINITY),
        day(103, Number.MAX_VALUE),
        day(104.5, 10),
        day(105, 1),
      ]),
    ];
    const result = dailyReleases(input, 100, 7);
    expect(result.reduce((sum, row) => sum + row.usd, 0)).toBe(2);
    expect(result[5]?.tokens).toHaveLength(1);
  });

  it("keeps empty dates honest without selecting a substitute token", () => {
    const result = dailyReleases([], 100, 30);
    expect(
      result.every((row) => row.usd === 0 && row.tokens.length === 0),
    ).toBe(true);
    expect(largestReleaseDays(result)).toEqual([]);
  });
});

describe("labels for the largest release dates", () => {
  it("takes the three largest combined values, then earlier dates for ties, without mutating the timeline", () => {
    const result = dailyReleases(
      [
        token("a", [
          day(100, 0, 40),
          day(101, 50),
          day(102, 50),
          day(103, 20, 40),
          day(104, 5),
        ]),
      ],
      100,
      7,
    );
    const order = result.map((row) => row.day);
    expect(largestReleaseDays(result).map((row) => row.day)).toEqual([
      103, 101, 102,
    ]);
    expect(result.map((row) => row.day)).toEqual(order);
  });

  it("labels only actual positive dates when fewer than three exist", () => {
    expect(
      largestReleaseDays(
        dailyReleases([token("a", [day(103, 1)])], 100, 7),
      ).map((row) => row.day),
    ).toEqual([103]);
  });
});
