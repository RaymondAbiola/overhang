import type { DayRow, TokenDetail, TokenRow } from "@overhang/core";
import { describe, expect, it } from "vitest";
import { nextMeaningfulRelease, releaseSchedule } from "./token-data";

const day = (value: number, cliff = 0, linear = 0): DayRow => ({
  day: value,
  cliff,
  linear,
  locks: 1,
});
const detail = (
  year: DayRow[],
  overrides: Partial<TokenRow> = {},
): TokenDetail => ({
  token: {
    mint: "test",
    reliable: true,
    flags: [],
    priceUsd: 2,
    volume24hUsd: 500,
    liquidityUsd: 1_000,
    ...overrides,
  } as TokenRow,
  year,
  locks: [],
  locksTotal: 0,
});

describe("the next meaningful token release", () => {
  it("selects the earliest qualifying UTC day and combines cliff and gradual amounts at the current price", () => {
    const input = detail([day(110, 10_000), day(101, 200, 300), day(100, 499)]);
    const original = structuredClone(input);
    expect(nextMeaningfulRelease(input, 100)).toMatchObject({
      day: 101,
      amount: 500,
      usd: 1_000,
      daysOfVolume: 2,
      liquidityMultiple: 1,
      exceedsLiquidity: false,
    });
    expect(input).toEqual(original);
  });

  it("can lead with a gradual release without requiring a cliff", () => {
    expect(
      nextMeaningfulRelease(detail([day(100, 0, 500)]), 100),
    ).toMatchObject({
      day: 100,
      cliff: 0,
      linear: 500,
      usd: 1_000,
    });
  });

  it("includes the start day and threshold but excludes past and beyond-year releases", () => {
    const rows = [
      day(99, 5_000),
      day(100, 500),
      day(464, 500),
      day(465, 10_000),
    ];
    expect(nextMeaningfulRelease(detail(rows), 100)?.day).toBe(100);
    expect(
      nextMeaningfulRelease(detail(rows.filter((row) => row.day !== 100)), 100)
        ?.day,
    ).toBe(464);
    expect(
      nextMeaningfulRelease(detail([day(100, 499), day(465, 10_000)]), 100),
    ).toBeNull();
    expect(nextMeaningfulRelease(detail([]), 100)).toBeNull();
  });

  it("does not turn unreliable or flagged pricing into a takeaway", () => {
    for (const overrides of [
      { reliable: false },
      { flags: ["paper_price"] },
      { priceUsd: null },
      { priceUsd: 0 },
      { priceUsd: -1 },
      { priceUsd: Number.NaN },
      { priceUsd: Number.POSITIVE_INFINITY },
    ] as Partial<TokenRow>[]) {
      expect(
        nextMeaningfulRelease(detail([day(100, 5_000)], overrides), 100),
      ).toBeNull();
    }
  });

  it("uses the selected day's value for ratios and requires strict excess for the sale-price caveat", () => {
    const input = detail([day(100, 500)], { next30dUsd: 999_999 });
    expect(nextMeaningfulRelease(input, 100)).toMatchObject({
      daysOfVolume: 2,
      liquidityMultiple: 1,
      exceedsLiquidity: false,
    });
    input.token.liquidityUsd = 999;
    expect(nextMeaningfulRelease(input, 100)?.exceedsLiquidity).toBe(true);
    input.token.liquidityUsd = 1_001;
    expect(nextMeaningfulRelease(input, 100)?.exceedsLiquidity).toBe(false);
  });

  it("omits unusable or overflowing ratios, while known zero liquidity still triggers the caveat", () => {
    for (const denominator of [
      0,
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MIN_VALUE,
    ]) {
      const result = nextMeaningfulRelease(
        detail([day(100, 500)], {
          volume24hUsd: denominator,
          liquidityUsd: denominator,
        }),
        100,
      );
      expect(result?.daysOfVolume).toBeNull();
      expect(result?.liquidityMultiple).toBeNull();
    }
    expect(
      nextMeaningfulRelease(detail([day(100, 500)], { liquidityUsd: 0 }), 100)
        ?.exceedsLiquidity,
    ).toBe(true);
    expect(
      nextMeaningfulRelease(detail([day(100, 500)], { liquidityUsd: -1 }), 100)
        ?.exceedsLiquidity,
    ).toBe(false);
  });

  it("ignores invalid amounts instead of manufacturing a numerical finding", () => {
    const rows = [
      day(100, Number.POSITIVE_INFINITY),
      day(101, -1, 1_000),
      day(102, Number.MAX_VALUE),
      day(103, 1_000, Number.NaN),
      day(104, 500),
    ];
    expect(nextMeaningfulRelease(detail(rows), 100)?.day).toBe(104);
  });
});

describe("token chart ranges", () => {
  it("shows daily 30-day values and weekly 90/365-day values without losing amounts at the boundaries", () => {
    const days = [
      day(99, 50),
      day(100, 10, 2),
      day(129, 3, 4),
      day(130, 5),
      day(189, 7, 1),
      day(190, 11),
      day(464, 13, 1),
      day(465, 100),
    ];
    for (const horizon of [30, 90, 365] as const) {
      const { width, rows } = releaseSchedule(days, 100, horizon);
      expect(width).toBe(horizon === 30 ? 1 : 7);
      expect(rows.length).toBe(horizon === 30 ? 30 : horizon === 90 ? 13 : 53);
      const included = days.filter(
        (row) => row.day >= 100 && row.day < 100 + horizon,
      );
      expect(rows.reduce((sum, row) => sum + row.cliff, 0)).toBe(
        included.reduce((sum, row) => sum + row.cliff, 0),
      );
      expect(rows.reduce((sum, row) => sum + row.linear, 0)).toBe(
        included.reduce((sum, row) => sum + row.linear, 0),
      );
      expect(rows[0]?.day).toBe(100);
      expect(rows.at(-1)?.endDay).toBe(100 + horizon - 1);
      expect(
        rows.every(
          (row) => row.endDay >= row.day && row.endDay - row.day < width,
        ),
      ).toBe(true);
    }
  });

  it("keeps missing dates as zero windows and labels the final partial week accurately", () => {
    const ninety = releaseSchedule([], 100, 90).rows;
    expect(ninety.every((row) => row.cliff === 0 && row.linear === 0)).toBe(
      true,
    );
    expect(ninety.at(-1)).toMatchObject({ day: 184, endDay: 189 });
    expect(releaseSchedule([], 100, 365).rows.at(-1)).toMatchObject({
      day: 464,
      endDay: 464,
    });
  });
});
