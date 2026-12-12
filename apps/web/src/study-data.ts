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

// The lead is fixed before looking at results: the window after the cliff, falling
// back to before, then the whole window, only when it has no usable result.
// Picking whichever window looks clear would find "clear" results by chance more
// often than the 95% interval allows, on a site that rebuilds every six hours.
export function leadingWindow(study: StudyResult): {
  key: WindowKey;
  clear: boolean;
} | null {
  if (!study.events.length) return null;
  const key = leadOrder.find(
    (k) =>
      usableSummary(study.summary.events[k]) &&
      usableSummary(study.summary.placebo[k]) &&
      usableGap(study.summary.gap[k]),
  );
  return key ? { key, clear: isClear(study.summary.gap[key]) } : null;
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
