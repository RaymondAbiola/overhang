import { describe, expect, it } from "vitest";
import type {
  SnapshotSummary,
  StudyResult,
  TokenDetail,
  TokenRow,
} from "@overhang/core";
import { heaviestCliff } from "./home-data";
import { cliffShare, studyShare, tokenShare } from "./share-data";
import { renderShareSvg } from "./share-svg";

const start = 20_000;
const source = { program: "test", scanned: 0, live: 0, tokens: 0 };
const snapshot: SnapshotSummary = {
  version: 1,
  generatedAt: new Date(start * 86400000).toISOString(),
  asOfUnix: start * 86400,
  horizonDays: 365,
  sources: { streamflow: source, jupiterLock: source },
  coverage: {
    tokensWithLocks: 0,
    tokensPriced: 0,
    tokensExcluded: 0,
    tokensReliable: 0,
  },
  headline: {
    unlock30dUsd: 0,
    tokensUnlocking30d: 0,
    tokensHeavy: 0,
    tokensNotable: 0,
  },
  attribution: {
    text: "Powered by Coingecko API",
    url: "https://www.coingecko.com/en/api/?utm_source=overhang&utm_medium=referral",
  },
  coingeckoCalls: 0,
};
const token = (mint: string, overrides: Partial<TokenRow> = {}): TokenRow =>
  ({
    mint,
    symbol: "TEST",
    name: "Test token",
    reliable: true,
    flags: [],
    priceUsd: 2,
    volume24hUsd: 100,
    liquidityUsd: 500,
    next30d: 500,
    supplyShare30: 0.5,
    days: [{ day: start + 1, cliff: 500, linear: 0, locks: 1 }],
    ...overrides,
  }) as TokenRow;
const detail = (overrides: Partial<TokenRow> = {}): TokenDetail => ({
  token: token("test", overrides),
  locks: [],
  locksTotal: 0,
  year: [{ day: start + 1, cliff: 250, linear: 250, locks: 1 }],
});
const stat = (median: number, ci: [number, number]) => ({
  n: 12,
  median,
  mean: median,
  ci,
  shareNegative: 0.5,
});
const study = (): StudyResult => {
  const events = stat(-0.1, [-0.2, -0.05]),
    ordinary = stat(0, [-0.1, 0.1]);
  return {
    generatedAt: "2026-12-10T00:00:00Z",
    params: { preDays: 30, postDays: 14 },
    candidates: 2,
    skipped: {},
    placebo: [],
    events: [100, 1].map((offset) => ({
      mint: offset === 100 ? "a" : "b",
      symbol: "TEST",
      day: start - offset,
      amount: 1000,
      valueUsd: 2000,
      daysOfVolume: 20,
      locks: 1,
      pre: 0,
      post: -0.1,
      full: -0.1,
      excess: { pre: 0, post: -0.1, full: -0.1 },
    })),
    summary: {
      tokens: 2,
      bySize: [],
      events: { pre: events, post: events, full: events },
      placebo: { pre: ordinary, post: { ...ordinary, n: 60 }, full: ordinary },
      gap: {
        pre: { gap: -0.1, ci: [-0.2, 0.1] },
        post: { gap: -0.1, ci: [-0.2, -0.05] },
        full: { gap: -0.1, ci: [-0.2, 0.1] },
      },
    },
  };
};

describe("share findings from the page selectors", () => {
  it("uses the heaviest cliff and derives its scale, supply share and paper-price caveat", () => {
    const cliff = heaviestCliff(
      [
        token("earlier", {
          days: [{ day: start, cliff: 500, linear: 0, locks: 1 }],
          volume24hUsd: 500,
        }),
        token("heavy"),
      ],
      start,
    );
    const card = cliffShare(cliff, snapshot)!;
    expect(card.filename).toContain("heavy");
    expect(card.metrics.map((metric) => metric.value)).toEqual([
      "10",
      "2×",
      "50%",
    ]);
    expect(card.finding).toBe("$1K at the snapshot price.");
    expect(card.context).toBe(
      "Its pools hold $500.00, so a sale this size could not happen at this price.",
    );
    expect(card.snapshot).toContain("UTC");
    expect(card.dates).toContain("UTC");
  });

  it("uses combined cliff and gradual releases for the next meaningful token day", () => {
    const card = tokenShare(detail(), snapshot)!;
    expect(card.metrics.map((metric) => metric.value)).toEqual(["10", "2×"]);
    expect(card.finding).toBe(
      "500 TEST scheduled · $1K at the snapshot price.",
    );
    const smaller = tokenShare(detail({ liquidityUsd: 2000 }), snapshot)!;
    expect(smaller.context).toBe("An unlock does not imply a sale.");
    expect(smaller.metrics[1]?.value).toBe("0.5×");
  });

  it("never offers individual images for unreliable or flagged tokens or absent findings", () => {
    for (const overrides of [
      { reliable: false },
      { flags: ["thin_market"] },
      { priceUsd: 0 },
    ] as Partial<TokenRow>[]) {
      const unsafe = detail(overrides);
      expect(tokenShare(unsafe, snapshot)).toBeNull();
      const cliff = {
        ...token("test").days[0]!,
        token: unsafe.token,
        usd: 1000,
        daysOfVolume: 10,
      };
      expect(cliffShare(cliff, snapshot)).toBeNull();
    }
    expect(cliffShare(undefined, snapshot)).toBeNull();
    expect(tokenShare({ ...detail(), year: [] }, snapshot)).toBeNull();
    expect(studyShare({ ...study(), events: [] }, snapshot)).toBeNull();
  });

  it("retains missing volume honestly and omits missing cliff supply and liquidity", () => {
    const input = token("test", { supplyShare30: null, liquidityUsd: 0 });
    const card = cliffShare(heaviestCliff([input], start), snapshot)!;
    expect(card.metrics).toHaveLength(1);
    expect(card.context).toContain("$0.00");
    expect(
      tokenShare(detail({ volume24hUsd: 0 }), snapshot)?.metrics[0]?.value,
    ).toBe("Not available");
  });

  it("leads with the after window and includes sample sizes and all three intervals", () => {
    const input = study();
    const card = studyShare(input, snapshot)!;
    expect(card.title).toBe("In the 14 days after a cliff");
    expect(card.metrics.map((metric) => metric.value)).toEqual([
      "-9.5%",
      "0.0%",
      "-9.5%",
    ]);
    expect(
      card.metrics.every((metric) =>
        metric.interval?.startsWith("95% interval:"),
      ),
    ).toBe(true);
    expect(card.context).toBe(
      "n = 12 unlock windows · n = 60 ordinary windows · 2 tokens",
    );
    // a clear before window does not take over the lead
    input.summary.gap.pre = { gap: 0.3, ci: [0.2, 0.4] };
    expect(studyShare(input, snapshot)?.title).toBe(
      "In the 14 days after a cliff",
    );
    expect(studyShare(input, snapshot)?.finding).toContain("worse");
  });

  it("says no clear difference when every usable difference interval includes zero", () => {
    const input = study();
    input.summary.gap.post.ci = [-0.2, 0];
    const card = studyShare(input, snapshot)!;
    expect(card.title).toBe("No clear difference");
    expect(card.finding).toContain("includes zero");
    expect(card.finding).not.toContain("worse");
  });
});

describe("the self-contained share SVG", () => {
  const fonts = {
    serif: "data:font/woff2;base64,d09GMg==",
    sans: "data:font/woff2;base64,d09GMg==",
  };
  const measure = (text: string, size: number) => text.length * size * 0.4;
  it("embeds both fonts, attribution, site identity and escaped snapshot text at the required dimensions", () => {
    const card = tokenShare(
      detail({ name: '<script>alert("a&b")</script>' }),
      snapshot,
    )!;
    const svg = renderShareSvg(card, fonts, measure);
    expect(svg).toContain('width="1200" height="630"');
    expect(svg.match(/data:font\/woff2;base64/g)).toHaveLength(2);
    expect(svg).toContain("Powered by Coingecko API");
    expect(svg).toContain("overhang.");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).not.toContain("<script>");
    expect(svg).toContain(card.snapshot);
    expect(svg).toContain("Mint: test");
    expect(svg).not.toContain("foreignObject");
  });

  it("refuses external fonts and illegibly long findings instead of generating a broken card", () => {
    const card = tokenShare(detail(), snapshot)!;
    expect(() =>
      renderShareSvg(
        card,
        { ...fonts, serif: "https://example.com/font.woff2" },
        measure,
      ),
    ).toThrow("Embedded fonts");
    expect(() =>
      renderShareSvg({ ...card, finding: "x".repeat(1000) }, fonts, measure),
    ).toThrow("too long");
  });
});
