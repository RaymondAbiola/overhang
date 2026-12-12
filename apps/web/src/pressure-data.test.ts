import { describe, expect, it } from "vitest";
import { heavyReason, metricPressure, relativePressure } from "./pressure-data";
import { liquidityShare, ratio } from "./lib";

describe("metric-specific pressure", () => {
  it("uses inclusive volume thresholds without rounding before classification", () => {
    expect(metricPressure(0.999, "volume")).toBe("light");
    expect(metricPressure(1, "volume")).toBe("notable");
    expect(metricPressure(4.999, "volume")).toBe("notable");
    expect(metricPressure(5, "volume")).toBe("heavy");
    expect(metricPressure(341, "volume")).toBe("heavy");
  });
  it("uses inclusive liquidity thresholds even when volume would be light", () => {
    expect(metricPressure(0.0999, "liquidity")).toBe("light");
    expect(metricPressure(0.1, "liquidity")).toBe("notable");
    expect(metricPressure(0.4999, "liquidity")).toBe("notable");
    expect(metricPressure(0.5, "liquidity")).toBe("heavy");
    expect(metricPressure(47, "liquidity")).toBe("heavy");
  });
  it("keeps unknown metrics unrated rather than treating them as zero", () => {
    for (const value of [null, Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      expect(metricPressure(value, "volume")).toBeNull();
      expect(metricPressure(value, "liquidity")).toBeNull();
    }
    expect(metricPressure(0, "volume")).toBe("light");
  });
});

describe("relative pressure and its explanation", () => {
  it("compares volume and liquidity in units of their heavy thresholds", () => {
    expect(relativePressure(5, 0.1)).toBe(1);
    expect(relativePressure(0.2, 0.5)).toBe(1);
    expect(relativePressure(10, 0.1)).toBe(2);
    expect(relativePressure(0.2, 1.5)).toBe(3);
    expect(relativePressure(1, 0.1)).toBe(0.2);
  });
  it("uses an available metric without inventing a missing one", () => {
    expect(relativePressure(null, 0.5)).toBe(1);
    expect(relativePressure(5, null)).toBe(1);
    expect(relativePressure(null, null)).toBeNull();
    expect(relativePressure(Number.NaN, Number.POSITIVE_INFINITY)).toBeNull();
  });
  it("names exactly the metrics that make a token heavy, using the shared formatters", () => {
    expect(heavyReason(0.94, 0.892)).toBe(
      `Heavy: releases equal ${liquidityShare(0.892)} of pool liquidity.`,
    );
    expect(heavyReason(5, 0.01)).toBe(
      `Heavy: releases equal ${ratio(5)} days of on-chain volume.`,
    );
    expect(heavyReason(341.2, 47.084)).toBe(
      `Heavy: releases equal ${ratio(341.2)} days of on-chain volume and ${liquidityShare(47.084)} pool liquidity.`,
    );
    expect(heavyReason(null, 0.5)).toBe(
      `Heavy: releases equal ${liquidityShare(0.5)} of pool liquidity.`,
    );
    expect(heavyReason(1, 0.1)).toBeNull();
    expect(heavyReason(null, null)).toBeNull();
  });
});
