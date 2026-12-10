import { describe, expect, it } from "vitest";
import type { DayRow, LockRow, TokenDetail, TokenRow } from "@overhang/core";
import {
  MIN_CLIFF_USD,
  cliffContext,
  heaviestCliff,
  isSelfLockedRelease,
  rankedTokens,
  upcomingCliffs,
} from "./home-data";
import type { UpcomingCliff } from "./home-data";

const day = (value: number, cliff: number): DayRow => ({
  day: value,
  cliff,
  linear: 0,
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
    priceUsd: 1,
    volume24hUsd: 1_000,
    liquidityUsd: 10_000,
    next7d: 1_000,
    next7dUsd: 1_000,
    next30d: 1_000,
    next30dUsd: 1_000,
    next90d: 1_000,
    next90dUsd: 1_000,
    days,
    ...overrides,
  }) as TokenRow;

describe("the opening release and calendar selection", () => {
  it("keeps the calendar in date order, then dollar value, with a stable mint tie-break", () => {
    const rows = upcomingCliffs(
      [
        token("later", [day(102, 100_000)]),
        token("small", [day(101, 2_000)]),
        token("b", [day(101, 3_000)]),
        token("a", [day(101, 3_000)]),
      ],
      100,
      30,
    );
    expect(rows.map((row) => row.token.mint)).toEqual([
      "a",
      "b",
      "small",
      "later",
    ]);
    expect(rows[0]?.usd).toBe(3_000);
    expect(rows[0]?.daysOfVolume).toBe(3);
  });

  it("excludes unreliable or flagged tokens even when they would otherwise lead", () => {
    const tokens = [
      token("unreliable", [day(100, 100_000)], { reliable: false }),
      token("flagged", [day(100, 100_000)], { flags: ["paper_price"] }),
      token("missing-price", [day(100, 100_000)], { priceUsd: null }),
      token("zero-price", [day(100, 100_000)], { priceUsd: 0 }),
      token("negative-price", [day(100, 100_000)], { priceUsd: -1 }),
      token("non-finite-price", [day(100, 100_000)], {
        priceUsd: Number.NaN,
      }),
      token("reliable", [day(101, 2_000)]),
    ];
    const rows = upcomingCliffs(tokens, 100, 30);
    expect(rows.map((row) => row.token.mint)).toEqual(["reliable"]);
    expect(heaviestCliff(tokens, 100)?.token.mint).toBe("reliable");
  });

  it("includes the threshold and UTC start day, but excludes past and out-of-window releases", () => {
    const rows = upcomingCliffs(
      [
        token("boundary", [
          day(99, 10_000),
          day(100, MIN_CLIFF_USD),
          day(101, MIN_CLIFF_USD - 1),
          day(129, MIN_CLIFF_USD),
          day(130, 10_000),
        ]),
      ],
      100,
      30,
    );
    expect(rows.map((row) => row.day)).toEqual([100, 129]);
  });

  it("recomputes amounts from price and preserves unavailable volume", () => {
    const input = [
      token("priced", [day(100, 500)], { priceUsd: 4, volume24hUsd: 0 }),
    ];
    const original = structuredClone(input);
    const rows = upcomingCliffs(input, 100, 30);
    expect(rows[0]?.usd).toBe(2_000);
    expect(rows[0]?.daysOfVolume).toBeNull();
    expect(heaviestCliff(input, 100)).toBeUndefined();
    expect(input).toEqual(original);
  });

  it("applies the calendar pressure filter without changing the unfiltered opening selection", () => {
    const tokens = [
      token("notable", [day(100, 1_000)]),
      token("heavy", [day(101, 2_000)], { next7dUsd: 5_000 }),
    ];
    expect(
      upcomingCliffs(tokens, 100, 7, "heavy").map((row) => row.token.mint),
    ).toEqual(["heavy"]);
    expect(heaviestCliff(tokens, 100)?.token.mint).toBe("heavy");
    expect(upcomingCliffs([], 100, 30)).toEqual([]);
    expect(heaviestCliff([], 100)).toBeUndefined();
  });
});

describe("the heaviest featured cliff", () => {
  it("ranks by cliff dollar value divided by 24-hour volume, ahead of dollar size and date", () => {
    const tokens = [
      token("earlier-larger-dollar-value", [day(100, 100_000)], {
        volume24hUsd: 100_000,
      }),
      token("later-heavier", [day(110, 2_000)], {
        priceUsd: 5,
        volume24hUsd: 1_000,
      }),
    ];
    const original = structuredClone(tokens);
    const selected = heaviestCliff(tokens, 100);
    expect(selected?.token.mint).toBe("later-heavier");
    expect(selected?.usd).toBe(10_000);
    expect(selected?.daysOfVolume).toBe(10);
    expect(tokens).toEqual(original);
  });

  it("breaks equal volume ratios by earlier date before mint or dollar value", () => {
    const selected = heaviestCliff(
      [
        token("a-later", [day(110, 10_000)], { volume24hUsd: 2_000 }),
        token("z-earlier", [day(100, 5_000)]),
      ],
      100,
    );
    expect(selected?.token.mint).toBe("z-earlier");
    expect(selected?.daysOfVolume).toBe(5);
  });

  it("breaks equal ratios on the same date by mint, independently of dollar value or input order", () => {
    const tokens = [
      token("b", [day(100, 10_000)], { volume24hUsd: 2_000 }),
      token("a", [day(100, 5_000)]),
    ];
    expect(heaviestCliff(tokens, 100)?.token.mint).toBe("a");
    expect(heaviestCliff([...tokens].reverse(), 100)?.token.mint).toBe("a");
  });

  it("excludes past, out-of-window and sub-threshold cliffs even when their ratios are larger", () => {
    const selected = heaviestCliff(
      [
        token("past", [day(99, 100_000)]),
        token("outside-window", [day(130, 100_000)]),
        token("under-threshold", [day(100, MIN_CLIFF_USD - 1)], {
          volume24hUsd: 1,
        }),
        token("threshold", [day(129, MIN_CLIFF_USD)]),
      ],
      100,
    );
    expect(selected?.token.mint).toBe("threshold");
    expect(selected?.day).toBe(129);
  });

  it("does not invent a ratio when volume is zero, negative or unavailable", () => {
    const tokens = [
      token("zero-volume", [day(100, 100_000)], { volume24hUsd: 0 }),
      token("negative-volume", [day(100, 100_000)], { volume24hUsd: -1 }),
      token("non-finite-volume", [day(100, 100_000)], {
        volume24hUsd: Number.NaN,
      }),
      token("infinite-volume", [day(100, 100_000)], {
        volume24hUsd: Number.POSITIVE_INFINITY,
      }),
    ];
    expect(heaviestCliff(tokens, 100)).toBeUndefined();
    expect(
      heaviestCliff([...tokens, token("rankable", [day(101, 2_000)])], 100)
        ?.token.mint,
    ).toBe("rankable");
  });
});

const contextCliff = (overrides: Partial<TokenRow> = {}): UpcomingCliff => {
  const result = upcomingCliffs(
    [token("context", [day(100, 5_000)], overrides)],
    100,
    30,
  )[0];
  if (!result) throw new Error("The test requires an eligible cliff.");
  return result;
};

describe("cliff market context", () => {
  it("derives liquidity multiple and this cliff's supply share rather than reusing the full 30-day share", () => {
    const result = cliffContext(
      contextCliff({
        priceUsd: 2,
        liquidityUsd: 2_000,
        next30d: 10_000,
        supplyShare30: 0.5,
      }),
    );
    expect(result).toEqual({
      liquidityMultiple: 5,
      totalSupply: 20_000,
      supplyShare: 0.25,
      exceedsLiquidity: true,
    });
  });

  it("omits supply figures when the input share or inferred supply is not usable", () => {
    for (const supplyShare30 of [
      null,
      0,
      -0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      const result = cliffContext(contextCliff({ supplyShare30 }));
      expect(result.totalSupply).toBeNull();
      expect(result.supplyShare).toBeNull();
    }
    for (const next30d of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(
        cliffContext(contextCliff({ next30d, supplyShare30: 0.5 })).supplyShare,
      ).toBeNull();
    }
  });

  it("shows the sale-price caveat only when the cliff value strictly exceeds known pool liquidity", () => {
    expect(
      cliffContext(contextCliff({ liquidityUsd: 4_999 })).exceedsLiquidity,
    ).toBe(true);
    expect(
      cliffContext(contextCliff({ liquidityUsd: 5_000 })).exceedsLiquidity,
    ).toBe(false);
    expect(
      cliffContext(contextCliff({ liquidityUsd: 5_001 })).exceedsLiquidity,
    ).toBe(false);
    expect(cliffContext(contextCliff({ liquidityUsd: 0 }))).toMatchObject({
      liquidityMultiple: null,
      exceedsLiquidity: true,
    });
    for (const liquidityUsd of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(cliffContext(contextCliff({ liquidityUsd }))).toMatchObject({
        liquidityMultiple: null,
        exceedsLiquidity: false,
      });
    }
  });

  it("does not render infinite ratios or inferred supply from overflowing arithmetic", () => {
    const result = cliffContext(
      contextCliff({
        liquidityUsd: Number.MIN_VALUE,
        next30d: Number.MAX_VALUE,
        supplyShare30: Number.MIN_VALUE,
      }),
    );
    expect(result).toEqual({
      liquidityMultiple: null,
      totalSupply: null,
      supplyShare: null,
      exceedsLiquidity: true,
    });
  });
});

const lock = (
  id: string,
  recipient: string,
  overrides: Partial<LockRow> = {},
): LockRow => ({
  id,
  recipient,
  funder: recipient,
  source: "streamflow",
  total: 5_000,
  remaining: 5_000,
  cliffTime: 100 * 86400 + 1,
  cliffAmount: 5_000,
  end: 100 * 86400 + 2,
  nextRelease: { time: 100 * 86400 + 1, amount: 5_000 },
  ...overrides,
});
const detail = (
  cliff: UpcomingCliff,
  locks: LockRow[],
  overrides: Partial<TokenDetail> = {},
): TokenDetail => ({
  token: cliff.token,
  locks,
  locksTotal: locks.length,
  year: [],
  ...overrides,
});

describe("the optional self-lock explanation", () => {
  it("requires each wallet receiving a release that day to have funded its lock", () => {
    const cliff = contextCliff();
    expect(
      isSelfLockedRelease(cliff, detail(cliff, [lock("a", "wallet-a")])),
    ).toBe(true);
    expect(
      isSelfLockedRelease(
        cliff,
        detail(cliff, [lock("a", "wallet-a", { funder: "other-wallet" })]),
      ),
    ).toBe(false);
    expect(isSelfLockedRelease(cliff, detail(cliff, [lock("a", "")]))).toBe(
      false,
    );
  });

  it("does not make a claim from truncated detail or incomplete next-release coverage", () => {
    const cliff = contextCliff();
    expect(
      isSelfLockedRelease(
        cliff,
        detail(cliff, [lock("a", "wallet-a")], { locksTotal: 2 }),
      ),
    ).toBe(false);
    expect(
      isSelfLockedRelease(
        cliff,
        detail(cliff, [lock("a", "wallet-a", { nextRelease: null })]),
      ),
    ).toBe(false);
    expect(isSelfLockedRelease(cliff, detail(cliff, []))).toBe(false);
  });

  it("checks the selected UTC date and allows an unrelated non-self-funded lock on another day", () => {
    const cliff = contextCliff();
    const future = lock("b", "wallet-b", {
      funder: "different-wallet",
      nextRelease: { time: 101 * 86400, amount: 5_000 },
    });
    expect(
      isSelfLockedRelease(
        cliff,
        detail(cliff, [lock("a", "wallet-a"), future]),
      ),
    ).toBe(true);
    expect(isSelfLockedRelease(cliff, detail(cliff, [future]))).toBe(false);
  });

  it("rejects mismatched tokens or daily schedules", () => {
    const cliff = contextCliff();
    const locks = [lock("a", "wallet-a")];
    expect(
      isSelfLockedRelease(
        cliff,
        detail(cliff, locks, { token: { ...cliff.token, mint: "different" } }),
      ),
    ).toBe(false);
    expect(
      isSelfLockedRelease(
        cliff,
        detail(cliff, locks, {
          token: { ...cliff.token, days: [day(100, 6_000)] },
        }),
      ),
    ).toBe(false);
  });

  it("rejects duplicate lock rows or a non-self-funded contributor among several releases", () => {
    const cliff = contextCliff({ days: [{ ...day(100, 5_000), locks: 2 }] });
    expect(
      isSelfLockedRelease(
        cliff,
        detail(cliff, [lock("same-id", "a"), lock("same-id", "b")]),
      ),
    ).toBe(false);
    expect(
      isSelfLockedRelease(
        cliff,
        detail(cliff, [lock("a", "a"), lock("b", "b", { funder: "other" })]),
      ),
    ).toBe(false);
    expect(
      isSelfLockedRelease(
        cliff,
        detail(cliff, [lock("a", "a"), lock("b", "b")]),
      ),
    ).toBe(true);
  });
});

describe("reliable token ranking presets", () => {
  it("orders the selected horizon's dollar releases, with deterministic mint ties", () => {
    const tokens = [
      token("z", [], { next30dUsd: 2_000 }),
      token("a", [], { next30dUsd: 2_000 }),
      token("largest", [], { next30dUsd: 3_000, next7dUsd: 1_000 }),
    ];
    const original = structuredClone(tokens);
    expect(rankedTokens(tokens, 100, 30).map((row) => row.token.mint)).toEqual([
      "largest",
      "a",
      "z",
    ]);
    expect(rankedTokens(tokens, 100, 7).map((row) => row.usd)).toEqual([
      1_000, 1_000, 1_000,
    ]);
    expect(
      rankedTokens(tokens, 100, 30, "all", "usd", true)[0]?.token.mint,
    ).toBe("a");
    expect(tokens).toEqual(original);
  });

  it("orders relative pressure quantitatively within the same heavy class", () => {
    const tokens = [
      token("volume", [], {
        next30dUsd: 10_000,
        volume24hUsd: 1_000,
        liquidityUsd: 100_000,
      }),
      token("liquidity", [], {
        next30dUsd: 1_500,
        volume24hUsd: 100_000,
        liquidityUsd: 1_000,
      }),
      token("light", [], {
        next30dUsd: 500,
        volume24hUsd: 1_000,
        liquidityUsd: 100_000,
      }),
    ];
    const rows = rankedTokens(tokens, 100, 30, "all", "pressure");
    expect(rows.map((row) => row.token.mint)).toEqual([
      "liquidity",
      "volume",
      "light",
    ]);
    expect(rows.map((row) => row.score)).toEqual([3, 2, 0.1]);
    expect(rows.map((row) => row.pressure)).toEqual([
      "heavy",
      "heavy",
      "light",
    ]);
  });

  it("uses earliest qualifying cliff dates and puts tokens without one last", () => {
    const tokens = [
      token("later", [day(110, 2_000)], { next30dUsd: 10_000 }),
      token("earlier", [
        day(99, 100_000),
        day(100, 999),
        day(105, 1_000),
        day(106, 5_000),
      ]),
      token("no-cliff", [], { next30dUsd: 100_000 }),
      token("outside-window", [day(130, 100_000)], { next30dUsd: 50_000 }),
    ];
    const rows = rankedTokens(tokens, 100, 30, "all", "cliff", true);
    expect(rows.map((row) => row.token.mint)).toEqual([
      "earlier",
      "later",
      "no-cliff",
      "outside-window",
    ]);
    expect(rows[0]?.nextCliff?.day).toBe(105);
    expect(rows[2]?.nextCliff).toBeNull();
    expect(
      rankedTokens(tokens, 100, 7, "all", "cliff", true)[0]?.token.mint,
    ).toBe("earlier");
  });

  it("excludes unreliable, flagged, unpriced and zero-release tokens from every preset", () => {
    const tokens = [
      token("valid", [day(100, 1_000)]),
      token("unreliable", [day(100, 1_000)], {
        reliable: false,
        next30dUsd: 1e9,
      }),
      token("flagged", [day(100, 1_000)], { flags: ["paper_price"] }),
      token("missing-price", [], { priceUsd: null }),
      token("invalid-price", [], { priceUsd: Number.NaN }),
      token("no-release", [], { next30d: 0 }),
      token("bad-value", [], { next30dUsd: Number.POSITIVE_INFINITY }),
    ];
    for (const sort of ["usd", "pressure", "cliff"] as const) {
      expect(
        rankedTokens(tokens, 100, 30, "all", sort, sort === "cliff").map(
          (row) => row.token.mint,
        ),
      ).toEqual(["valid"]);
    }
  });

  it("recomputes pressure and filters for the selected window, preserving the chosen sort", () => {
    const tokens = [
      token("seven-heavy", [], {
        next7dUsd: 5_000,
        next30dUsd: 500,
        liquidityUsd: 100_000,
      }),
      token("thirty-heavy", [], {
        next7dUsd: 100,
        next30dUsd: 10_000,
        liquidityUsd: 100_000,
      }),
    ];
    expect(
      rankedTokens(tokens, 100, 7, "heavy", "pressure").map(
        (row) => row.token.mint,
      ),
    ).toEqual(["seven-heavy"]);
    expect(
      rankedTokens(tokens, 100, 30, "heavy", "pressure").map(
        (row) => row.token.mint,
      ),
    ).toEqual(["thirty-heavy"]);
    expect(rankedTokens([], 100, 30)).toEqual([]);
  });

  it("keeps unavailable ratios last for both sort directions and never labels them light", () => {
    const tokens = [
      token("missing", [], { volume24hUsd: 0, liquidityUsd: 0 }),
      token("known", []),
    ];
    for (const ascending of [true, false]) {
      const rows = rankedTokens(tokens, 100, 30, "all", "volume", ascending);
      expect(rows.map((row) => row.token.mint)).toEqual(["known", "missing"]);
      expect(rows[1]).toMatchObject({
        volume: null,
        liquidity: null,
        pressure: null,
        score: null,
      });
    }
  });
});
