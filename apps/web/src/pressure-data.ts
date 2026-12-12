import type { Pressure } from "@overhang/core";
import { PRESSURE_THRESHOLDS, liquidityShare, ratio } from "./lib";

export type PressureMetric = keyof typeof PRESSURE_THRESHOLDS;
export const usableRatio = (value: number | null): value is number =>
  value != null && Number.isFinite(value) && value >= 0;

export function metricPressure(
  value: number | null,
  metric: PressureMetric,
): Pressure | null {
  if (!usableRatio(value)) return null;
  const thresholds = PRESSURE_THRESHOLDS[metric];
  return value >= thresholds.heavy
    ? "heavy"
    : value >= thresholds.notable
      ? "notable"
      : "light";
}

export function relativePressure(
  volume: number | null,
  liquidity: number | null,
) {
  const scores = [
    usableRatio(volume) ? volume / PRESSURE_THRESHOLDS.volume.heavy : null,
    usableRatio(liquidity)
      ? liquidity / PRESSURE_THRESHOLDS.liquidity.heavy
      : null,
  ].filter((value): value is number => value != null);
  return scores.length ? Math.max(...scores) : null;
}

export function heavyReason(volume: number | null, liquidity: number | null) {
  const reasons: string[] = [];
  if (metricPressure(volume, "volume") === "heavy")
    reasons.push(`${ratio(volume)} days of on-chain volume`);
  if (metricPressure(liquidity, "liquidity") === "heavy")
    reasons.push(
      `${liquidityShare(liquidity)}${liquidity! > 1 ? "" : " of"} pool liquidity`,
    );
  return reasons.length
    ? `Heavy: releases equal ${reasons.join(" and ")}.`
    : null;
}
