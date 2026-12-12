import type { StudyResult } from "@overhang/core";
import { describe, expect, it } from "vitest";
import {
  hasObservations,
  WINDOW_KEYS,
  comparisonScale,
  isClear,
  leadingWindow,
  usableSummary,
  windowLabel,
} from "./study-data";
import type { WindowKey } from "./study-data";

const summary = (median = -0.1, ci: [number, number] = [-0.2, 0.1]) => ({
  n: 10,
  median,
  ci,
  mean: median,
  shareNegative: 0.5,
});
const fixture = (): StudyResult => ({
  generatedAt: "2026-12-10T00:00:00.000Z",
  params: { preDays: 30, postDays: 14 },
  candidates: 1,
  skipped: {},
  events: [
    {
      mint: "test",
      symbol: "test",
      day: 20_000,
      amount: 1,
      valueUsd: 1,
      daysOfVolume: 1,
      locks: 1,
      pre: 0,
      post: 0,
      full: 0,
      excess: { pre: 0, post: 0, full: 0 },
    },
  ],
  placebo: [],
  summary: {
    events: { pre: summary(), post: summary(), full: summary() },
    placebo: { pre: summary(), post: summary(), full: summary() },
    gap: {
      pre: { gap: -0.1, ci: [-0.2, 0.1] },
      post: { gap: -0.1, ci: [-0.2, 0.1] },
      full: { gap: -0.1, ci: [-0.2, 0.1] },
    },
    tokens: 1,
    bySize: [],
  },
});

describe("the study lead", () => {
  it("chooses the clear difference whose nearest interval bound is furthest from zero, rather than the biggest median", () => {
    const study = fixture();
    study.summary.gap = {
      pre: { gap: -0.5, ci: [-0.7, -0.01] },
      post: { gap: -0.2, ci: [-0.3, -0.1] },
      full: { gap: -0.4, ci: [-0.6, -0.05] },
    };
    const original = structuredClone(study);
    expect(leadingWindow(study)).toEqual({ key: "post", clear: true });
    expect(study).toEqual(original);
  });

  it("always leads with the after window, even when another window looks clear", () => {
    for (const key of ["pre", "full"] as WindowKey[]) {
      const study = fixture();
      study.summary.gap[key] = { gap: 0.2, ci: [0.1, 0.3] };
      expect(leadingWindow(study)).toEqual({ key: "post", clear: false });
    }
  });

  it("falls back to before, then whole window, only when after is unusable", () => {
    const study = fixture();
    for (const key of WINDOW_KEYS)
      study.summary.gap[key] = { gap: -0.2, ci: [-0.3, -0.1] };
    expect(leadingWindow(study)?.key).toBe("post");
    study.summary.placebo.post.n = 0;
    expect(leadingWindow(study)?.key).toBe("pre");
    study.summary.events.pre.n = 0;
    expect(leadingWindow(study)?.key).toBe("full");
  });

  it("reports no clear difference for crossing or zero-touching intervals", () => {
    const study = fixture();
    study.summary.gap.post.ci = [-0.3, 0];
    study.summary.gap.pre.ci = [0, 0.3];
    expect(leadingWindow(study)).toEqual({ key: "post", clear: false });
    for (const key of WINDOW_KEYS)
      expect(isClear(study.summary.gap[key])).toBe(false);
    study.summary.events.post.n = 0;
    expect(leadingWindow(study)).toEqual({ key: "pre", clear: false });
  });

  it("rejects incomplete, nonfinite and reversed intervals rather than inventing a finding", () => {
    const study = fixture();
    study.summary.gap.post = { gap: -0.2, ci: [-0.1, -0.3] };
    study.summary.gap.pre.gap = Number.NaN;
    study.summary.gap.full.ci = [Number.NEGATIVE_INFINITY, -0.1];
    expect(leadingWindow(study)).toBeNull();
    const missing = JSON.parse(JSON.stringify(fixture())) as StudyResult;
    missing.summary.events.post.median = null as unknown as number;
    missing.summary.gap.pre.ci = [null as unknown as number, -0.1];
    missing.summary.placebo.full.n = 0;
    expect(leadingWindow(missing)).toBeNull();
    expect(leadingWindow({ ...fixture(), events: [] })).toBeNull();
  });

  it("uses runtime window lengths in chart and lead labels", () => {
    expect(windowLabel("post", { postDays: 21 })).toBe("21 days after");
    expect(windowLabel("pre", { preDays: 7 })).toBe("7 days before");
    expect(windowLabel("full", {})).toBe("Whole window");
  });
});

describe("the comparison chart's shared scale", () => {
  it("converts log returns before placing medians and interval endpoints on the same axis", () => {
    const study = fixture();
    study.summary.events.pre = summary(Math.log(0.75), [
      Math.log(0.5),
      Math.log(0.9),
    ]);
    study.summary.placebo.full = summary(Math.log(1.2), [
      Math.log(1.1),
      Math.log(1.5),
    ]);
    const scale = comparisonScale(study);
    expect(scale.left).toBeCloseTo(-0.6);
    expect(scale.right).toBeCloseTo(0.6);
    expect(scale.position(0)).toBeCloseTo(50);
    expect(scale.position(Math.log(0.75))).toBeCloseTo(30);
    expect(scale.position(Math.log(1.5))).toBeCloseTo(90);
    for (const key of WINDOW_KEYS) {
      for (const row of [
        study.summary.events[key],
        study.summary.placebo[key],
      ]) {
        for (const value of [...row.ci, row.median]) {
          expect(scale.position(value)).toBeGreaterThan(2);
          expect(scale.position(value)).toBeLessThan(98);
        }
      }
    }
  });

  it("keeps an empty or zero-return scale usable and excludes invalid rows", () => {
    const study = fixture();
    for (const key of WINDOW_KEYS) {
      study.summary.events[key] = summary(0, [0, 0]);
      study.summary.placebo[key] = summary(0, [0, 0]);
    }
    expect(comparisonScale(study).position(0)).toBe(50);
    for (const key of WINDOW_KEYS) {
      study.summary.events[key].n = 0;
      study.summary.placebo[key].median = Number.POSITIVE_INFINITY;
    }
    expect(comparisonScale(study).position(0)).toBe(50);
    expect(usableSummary(summary(1_000))).toBe(false);
    expect(usableSummary(summary(-0.1, [0.2, -0.2]))).toBe(false);
  });
});

describe("hasObservations", () => {
  it("counts events that have no interval because too few tokens qualify", () => {
    const one = { n: 1, median: -0.1, mean: -0.1, shareNegative: 1, ci: [Number.NaN, Number.NaN] as [number, number] };
    expect(hasObservations(one)).toBe(true);
    expect(usableSummary(one)).toBe(false);
    expect(hasObservations({ ...one, n: 0, median: Number.NaN })).toBe(false);
  });
});
