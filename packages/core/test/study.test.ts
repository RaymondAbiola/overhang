import { describe, expect, it } from "vitest";
import type { Lock } from "../src/schedule.ts";
import {
  type DayBar,
  STUDY,
  cliffEvents,
  dropOverlapping,
  median,
  medianGap,
  placeboDays,
  selectStudyEvents,
  summarize,
  windowReturns,
  withinTokenExcess,
  withinTokenGap,
} from "../src/study.ts";

const D = 86_400n;
const lock = (over: Partial<Lock>): Lock => ({
  source: "streamflow", id: "l", mint: "A", recipient: "r", funder: "f",
  total: 1_000n, cliffTime: 100n * D, cliffAmount: 500n, end: 200n * D, unlocked: () => 0n, nextReleaseAfter: () => null,
  ...over,
});

// A synthetic price series: `price(day)` for every day in [from, to].
function series(from: number, to: number, price: (d: number) => number, volume = 10_000): Map<number, DayBar> {
  const m = new Map<number, DayBar>();
  for (let d = from; d <= to; d++) m.set(d, { day: d, close: price(d), volumeUsd: volume });
  return m;
}

describe("cliffEvents", () => {
  it("groups cliffs by token and day and ignores small or future cliffs", () => {
    const ev = cliffEvents(
      [
        lock({ id: "a", cliffAmount: 500n }),
        lock({ id: "b", cliffAmount: 200n, total: 1_000n, cliffTime: 100n * D + 50n }),
        lock({ id: "small", cliffAmount: 99n, total: 1_000n }),
        lock({ id: "future", cliffTime: 900n * D }),
        lock({ id: "other", mint: "B", cliffTime: 101n * D }),
      ],
      500n * D,
    );
    expect(ev).toEqual([
      { mint: "A", day: 100, amount: 700n, locks: 2 },
      { mint: "B", day: 101, amount: 500n, locks: 1 },
    ]);
  });
});

describe("dropOverlapping", () => {
  it("keeps the first of events closer than the gap, per token", () => {
    const ev = [100, 120, 146, 300].map((day) => ({ mint: "A", day, amount: 1n, locks: 1 }));
    expect(dropOverlapping([...ev, { mint: "B", day: 110, amount: 1n, locks: 1 }]).map((e) => `${e.mint}${e.day}`)).toEqual([
      "A100", "B110", "A146", "A300",
    ]);
  });
});

describe("selectStudyEvents", () => {
  const ev = (day: number, amount: bigint) => ({ mint: "A", day, amount, locks: 1 });

  it("lets a large cliff stand even when a tiny cliff came a few weeks earlier", () => {
    // supply 1,000 whole tokens at 6 decimals; 1% is 10 tokens
    const r = selectStudyEvents([ev(100, 1_000_000n), ev(120, 50_000_000n)], 6, 1_000, 0.01);
    expect(r.kept.map((e) => e.day)).toEqual([120]);
    expect(r).toMatchObject({ underShare: 1, overlapping: 0 });
    expect(r.material.map((e) => e.day)).toEqual([120]);
  });

  // selection sees no prices: the earlier cliff wins even if it later fails a price
  // check, since its release would sit inside the later event's window
  it("still drops a material event that overlaps an earlier material one", () => {
    const r = selectStudyEvents([ev(100, 20_000_000n), ev(120, 50_000_000n), ev(200, 10_000_000n)], 6, 1_000, 0.01);
    expect(r.kept.map((e) => e.day)).toEqual([100, 200]);
    expect(r).toMatchObject({ underShare: 0, overlapping: 1 });
  });

  it("measures nothing when the supply is unknown", () => {
    expect(selectStudyEvents([ev(100, 1n)], 6, null, 0.01)).toMatchObject({ kept: [], underShare: 1 });
  });
});

describe("windowReturns", () => {
  const sol = series(0, 400, () => 100);

  it("measures the token against SOL before and after the event", () => {
    // token falls 10% across the 30 days before, then 20% after
    const tok = series(0, 400, (d) => (d <= 170 ? 1 : d < 199 ? 1 : d <= 199 ? 0.9 : 0.72));
    const r = windowReturns(200, tok, sol);
    if (typeof r === "string") throw new Error(r);
    expect(Math.expm1(r.pre)).toBeCloseTo(-0.1, 10);
    expect(Math.expm1(r.post)).toBeCloseTo(-0.2, 10);
    expect(Math.expm1(r.full)).toBeCloseTo(-0.28, 10);
  });

  it("nets out SOL's own move", () => {
    const tok = series(0, 400, (d) => (d < 199 ? 1 : 1.1));
    const solUp = series(0, 400, (d) => (d < 199 ? 100 : 110));
    const r = windowReturns(200, tok, solUp);
    if (typeof r === "string") throw new Error(r);
    expect(r.pre).toBeCloseTo(0, 12);
  });

  it("spans exactly 30 daily moves before and 14 after", () => {
    // the token compounds 1% a day, SOL is flat, so each window's log return counts its days
    const tok = series(0, 400, (d) => 1.01 ** d);
    const r = windowReturns(200, tok, sol);
    if (typeof r === "string") throw new Error(r);
    expect(r.pre / Math.log(1.01)).toBeCloseTo(30, 9);
    expect(r.post / Math.log(1.01)).toBeCloseTo(14, 9);
    expect(r.full / Math.log(1.01)).toBeCloseTo(44, 9);
  });

  it("skips windows with a missing price or a token that barely traded", () => {
    const gap = series(0, 400, () => 1);
    gap.delete(213); // the last close of the 14-day after window
    expect(windowReturns(200, gap, sol)).toBe("missing_prices");
    expect(windowReturns(200, series(0, 400, () => 1, 100), sol)).toBe("thin_trading");
  });

  it("counts traded days over the 30 days before only, not the extra starting close", () => {
    // traded on day-31 and on 19 of the 30 days before: one short of the 20 required
    const tok = series(0, 400, () => 1, 0);
    tok.set(169, { day: 169, close: 1, volumeUsd: 10_000 });
    for (let d = 181; d <= 199; d++) tok.set(d, { day: d, close: 1, volumeUsd: 10_000 });
    expect(windowReturns(200, tok, sol)).toBe("thin_trading");
    tok.set(180, { day: 180, close: 1, volumeUsd: 10_000 });
    expect(typeof windowReturns(200, tok, sol)).toBe("object");
  });
});

describe("statistics", () => {
  it("computes medians of odd and even samples", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });

  it("gives a reproducible bootstrap interval around the median", () => {
    const xs = Array.from({ length: 200 }, (_, i) => (i - 100) / 100);
    const a = summarize(xs, 7);
    expect(a).toEqual(summarize(xs, 7));
    expect(a.ci[0]).toBeLessThanOrEqual(a.median);
    expect(a.ci[1]).toBeGreaterThanOrEqual(a.median);
    expect(a.n).toBe(200);
    expect(a.shareNegative).toBe(0.5);
  });

  it("resamples whole tokens when given groups, and leaves out an interval for too few", () => {
    const xs = Array.from({ length: 40 }, (_, i) => (i % 4) / 10);
    // four tokens with ten windows each: too few tokens for an honest interval
    const few = summarize(xs, 5, xs.map((_, i) => `t${i % 4}`));
    expect(few.median).toBeCloseTo(summarize(xs, 5).median, 12);
    expect(few.ci.every(Number.isNaN)).toBe(true);
    const many = summarize(xs, 5, xs.map((_, i) => `t${i % 20}`));
    expect(many.ci.every(Number.isFinite)).toBe(true);
  });

  it("finds a clear gap between event and placebo medians", () => {
    const events = Array.from({ length: 100 }, (_, i) => -0.2 + (i % 10) / 100);
    const placebo = Array.from({ length: 100 }, (_, i) => (i % 10) / 100);
    const g = medianGap(events, placebo, 3);
    expect(g.gap).toBeCloseTo(-0.2, 10);
    expect(g.ci[1]).toBeLessThan(0);
  });
});

describe("placeboDays", () => {
  it("picks days with a full window, far from any cliff, deterministically", () => {
    const tok = series(0, 600, () => 1);
    const days = placeboDays("A", tok, [300]);
    expect(days).toEqual(placeboDays("A", tok, [300]));
    expect(days.length).toBeGreaterThan(0);
    expect(days.length).toBeLessThanOrEqual(STUDY.placeboPerToken);
    for (const [i, d] of days.entries()) {
      if (i > 0) expect(d - days[i - 1]!).toBeGreaterThanOrEqual(STUDY.minGapDays);
      expect(Math.abs(d - 300)).toBeGreaterThanOrEqual(STUDY.minGapDays);
      expect(tok.has(d - STUDY.preDays) && tok.has(d + STUDY.postDays)).toBe(true);
    }
  });
});

describe("placeboDays with a usability check", () => {
  it("draws only from usable days, so rejected days cannot crowd them out", () => {
    const tok = series(0, 600, () => 1);
    // 21 usable days, the rest fail the trading test
    const usable = (d: number) => d >= 400 && d <= 420;
    // drawing first and checking after finds none for this token
    expect(placeboDays("A", tok, []).filter(usable)).toEqual([]);
    const days = placeboDays("A", tok, [], STUDY.placeboPerToken, usable);
    expect(days.length).toBe(1);
    expect(days.every(usable)).toBe(true);
  });
});

describe("withinTokenExcess", () => {
  it("compares each event with the median of its own token's ordinary windows", () => {
    const events = [
      { mint: "A", pre: -0.1, post: -0.2, full: -0.3 },
      { mint: "B", pre: 0, post: 0, full: 0 },
    ];
    const placebo = [
      { mint: "A", pre: 0, post: -0.1, full: -0.1 },
      { mint: "A", pre: -0.2, post: -0.3, full: -0.5 },
      { mint: "A", pre: 0.1, post: 0.1, full: 0.2 },
    ];
    const [a, b] = withinTokenExcess(events, placebo);
    expect(a!.pre).toBeCloseTo(-0.1, 12);
    expect(a!.post).toBeCloseTo(-0.1, 12);
    expect(a!.full).toBeCloseTo(-0.2, 12);
    // a token with no ordinary window is not compared at all
    expect(b).toBeNull();
  });
});

describe("withinTokenGap", () => {
  const ev = (mint: string, value: number) => ({ mint, value });

  it("gives no interval for one event, however its controls vary", () => {
    const g = withinTokenGap([ev("A", -0.3)], [ev("A", -0.5), ev("A", 0), ev("A", 0.6)], 1);
    expect(g.gap).toBeCloseTo(-0.3, 12);
    expect(g.tokens).toBe(1);
    expect(g.ci.every(Number.isNaN)).toBe(true);
  });

  it("widens the interval when each token's ordinary windows disagree", () => {
    const mints = Array.from({ length: 30 }, (_, i) => `T${i}`);
    const events = mints.map((m, i) => ev(m, -0.05 + (i % 5) / 100));
    const tight = mints.flatMap((m) => [ev(m, 0), ev(m, 0), ev(m, 0)]);
    const loose = mints.flatMap((m) => [ev(m, -0.4), ev(m, 0), ev(m, 0.4)]);
    const a = withinTokenGap(events, tight, 9);
    const b = withinTokenGap(events, loose, 9);
    // same point estimate, since each token's ordinary median is 0 either way
    expect(b.gap).toBeCloseTo(a.gap, 12);
    expect(b.ci[1] - b.ci[0]).toBeGreaterThan(a.ci[1] - a.ci[0]);
    expect(withinTokenGap(events, loose, 9)).toEqual(b);
  });

  it("leaves out events whose token has no ordinary window", () => {
    const g = withinTokenGap([ev("A", -0.1), ev("B", 5)], [ev("A", 0)], 1);
    expect(g.gap).toBeCloseTo(-0.1, 12);
    expect(g.tokens).toBe(1);
  });
});
