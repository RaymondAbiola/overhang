import type { StudyResult } from "@overhang/core";

export type WindowKey = "pre" | "post" | "full";
export const WINDOW_KEYS: WindowKey[] = ["pre", "post", "full"];
const leadOrder: WindowKey[] = ["post", "pre", "full"];
type Summary = StudyResult["summary"]["events"][WindowKey];
type Gap = StudyResult["summary"]["gap"][WindowKey];

export const finite = (value: number | null | undefined): value is number =>
  value != null && Number.isFinite(value);

export const validInterval = (ci: [number, number]) =>
  ci.every(finite) && ci[0] <= ci[1] && ci.every((v) => finite(Math.expm1(v)));

// observations exist, whether or not there are enough tokens for an interval
export const hasObservations = (summary: Summary) =>
  summary.n > 0 && finite(summary.median) && finite(Math.expm1(summary.median));

export function usableSummary(summary: Summary): boolean {
  return (
    summary.n > 0 &&
    finite(summary.median) &&
    finite(Math.expm1(summary.median)) &&
    validInterval(summary.ci)
  );
}

export const usableGap = (gap: Gap) =>
  finite(gap.gap) && finite(Math.expm1(gap.gap)) && validInterval(gap.ci);

export function isClear(gap: Gap): boolean {
  return usableGap(gap) && (gap.ci[0] > 0 || gap.ci[1] < 0);
}

export function leadingWindow(study: StudyResult): {
  key: WindowKey;
  clear: boolean;
} | null {
  if (!study.events.length) return null;
  const available = leadOrder.filter(
    (key) =>
      usableSummary(study.summary.events[key]) &&
      usableSummary(study.summary.placebo[key]) &&
      usableGap(study.summary.gap[key]),
  );
  const clearance = (key: WindowKey) =>
    Math.min(...study.summary.gap[key].ci.map(Math.abs));
  const clear = available
    .filter((key) => isClear(study.summary.gap[key]))
    .sort((a, b) => clearance(b) - clearance(a));
  const key = clear[0] ?? available[0];
  return key ? { key, clear: clear.length > 0 } : null;
}

export const windowLabel = (key: WindowKey, params: StudyResult["params"]) =>
  key === "pre"
    ? `${params.preDays} days before`
    : key === "post"
      ? `${params.postDays} days after`
      : "Whole window";

export function comparisonScale(study: StudyResult) {
  const values = WINDOW_KEYS.flatMap((key) => [
    study.summary.events[key],
    study.summary.placebo[key],
  ])
    .filter(usableSummary)
    .flatMap((row) => [...row.ci, row.median].map(Math.expm1));
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const padding = Math.max((max - min) * 0.1, 0.01);
  const left = min - padding;
  const right = max + padding;
  return {
    left,
    right,
    position: (logReturn: number) =>
      2 + ((Math.expm1(logReturn) - left) / (right - left)) * 96,
  };
}
