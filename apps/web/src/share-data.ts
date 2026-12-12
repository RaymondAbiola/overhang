import type { SnapshotSummary, StudyResult, TokenDetail } from "@overhang/core";
import type { UpcomingCliff } from "./home-data";
import { cliffContext, MIN_CLIFF_USD } from "./home-data";
import { date, DAY, logPercent, money, number, ratio, timestamp } from "./lib";
import { leadingWindow, windowLabel } from "./study-data";
import {
  MIN_RELEASE_USD,
  nextMeaningfulRelease,
  usableMarket,
} from "./token-data";

export interface ShareCard {
  kind: "cliff" | "study" | "token";
  filename: string;
  eyebrow: string;
  title: string;
  dates: string;
  metrics: { value: string; label: string; interval?: string }[];
  finding: string;
  context: string;
  note: string;
  identity: string;
  snapshot: string;
  attributionUrl: string;
}

const base = (
  summary: SnapshotSummary,
  kind: ShareCard["kind"],
  mint = "",
) => ({
  kind,
  filename: `overhang-${kind}${mint ? `-${mint.replace(/[^a-zA-Z0-9]/g, "")}` : ""}-${summary.asOfUnix}.png`,
  snapshot: `Snapshot: ${timestamp(summary.asOfUnix)}`,
  attributionUrl: summary.attribution.url,
});

const caveat = (liquidity: number, exceeds: boolean) =>
  exceeds
    ? `Its pools hold ${money(liquidity)}, so a sale this size could not happen at this price.`
    : "An unlock does not imply a sale.";

export function cliffShare(
  cliff: UpcomingCliff | undefined,
  summary: SnapshotSummary,
): ShareCard | null {
  const start = Math.floor(summary.asOfUnix / DAY);
  if (
    !cliff ||
    !usableMarket(cliff.token) ||
    !Number.isInteger(cliff.day) ||
    cliff.day < start ||
    cliff.day >= start + 30 ||
    !Number.isFinite(cliff.usd) ||
    cliff.usd < MIN_CLIFF_USD ||
    cliff.daysOfVolume == null ||
    !Number.isFinite(cliff.daysOfVolume) ||
    cliff.daysOfVolume <= 0
  )
    return null;
  const { token } = cliff;
  const context = cliffContext(cliff);
  return {
    ...base(summary, "cliff", token.mint),
    eyebrow: "The heaviest cliff, next 30 days",
    title: `${token.name} (${token.symbol})`,
    dates: `Cliff: ${date(cliff.day)} UTC · Window: ${date(start)} to ${date(start + 29)} UTC`,
    metrics: [
      { value: ratio(cliff.daysOfVolume), label: "days of on-chain volume" },
      ...(context.liquidityMultiple == null
        ? []
        : [
            {
              value: `${ratio(context.liquidityMultiple)}×`,
              label: "the liquidity in its pools",
            },
          ]),
      ...(context.supplyShare == null
        ? []
        : [
            {
              value: `${number(context.supplyShare * 100)}%`,
              label: "of total supply",
            },
          ]),
    ],
    finding: `${money(cliff.usd)} at the snapshot price.`,
    context: caveat(token.liquidityUsd, context.exceedsLiquidity),
    note: `Cliffs of ${money(MIN_CLIFF_USD)} or more, ranked by cliff value / 24h on-chain volume.`,
    identity: `Mint: ${token.mint} · An unlock does not imply a sale.`,
  };
}

export function tokenShare(
  detail: TokenDetail,
  summary: SnapshotSummary,
): ShareCard | null {
  const next = nextMeaningfulRelease(
    detail,
    Math.floor(summary.asOfUnix / DAY),
  );
  if (!next || !Number.isInteger(next.day)) return null;
  const { token } = detail;
  return {
    ...base(summary, "token", token.mint),
    eyebrow: "Next meaningful release",
    title: `${token.name} (${token.symbol})`,
    dates: `${date(next.day)} UTC · Cliff and gradual releases combined`,
    metrics: [
      { value: ratio(next.daysOfVolume), label: "days of on-chain volume" },
      {
        value:
          next.liquidityMultiple == null
            ? "Not available"
            : `${ratio(next.liquidityMultiple)}×`,
        label: "the liquidity in its pools",
      },
    ],
    finding: `${number(next.amount)} ${token.symbol} scheduled · ${money(next.usd)} at the snapshot price.`,
    context: caveat(token.liquidityUsd, next.exceedsLiquidity),
    note: `First UTC day in the next year with at least ${money(MIN_RELEASE_USD)} of releases.`,
    identity: `Mint: ${token.mint} · An unlock does not imply a sale.`,
  };
}

export function studyShare(
  study: StudyResult,
  summary: SnapshotSummary,
): ShareCard | null {
  const lead = leadingWindow(study);
  const days = study.events.map((event) => event.day);
  if (!lead || days.some((day) => !Number.isInteger(day))) return null;
  const events = study.summary.events[lead.key];
  const ordinary = study.summary.placebo[lead.key];
  const gap = study.summary.gap[lead.key];
  const interval = (ci: [number, number]) =>
    `95% interval: ${logPercent(ci[0])} to ${logPercent(ci[1])}`;
  const window =
    lead.key === "full"
      ? `${number(study.params.preDays)} days before to ${number(study.params.postDays)} days after a cliff`
      : `${windowLabel(lead.key, study.params)} a cliff`;
  const relative = `${(Math.abs(Math.expm1(gap.gap)) * 100).toFixed(1)}% ${gap.gap < 0 ? "worse" : "better"}`;
  const built = Date.parse(study.generatedAt) / 1000;
  return {
    ...base(summary, "study"),
    eyebrow: "The unlock study",
    title: lead.clear ? `In the ${window}` : "No clear difference",
    dates: `${lead.clear ? "Cliff dates" : window}: ${date(Math.min(...days))} to ${date(Math.max(...days))} UTC`,
    metrics: [
      {
        value: logPercent(events.median),
        label: "Median unlock vs SOL",
        interval: interval(events.ci),
      },
      {
        value: logPercent(ordinary.median),
        label: "Ordinary windows vs SOL",
        interval: interval(ordinary.ci),
      },
      {
        value: logPercent(gap.gap),
        label: "Median difference, same token",
        interval: interval(gap.ci),
      },
    ],
    finding: lead.clear
      ? `${relative} than the same token's ordinary windows. The interval excludes zero.`
      : `Compared with the same token's ordinary windows, the interval includes zero. No clear difference.`,
    context: `n = ${number(events.n)} unlock windows · n = ${number(ordinary.n)} ordinary windows · ${number(new Set(study.events.map((event) => event.mint)).size)} tokens`,
    note: Number.isFinite(built)
      ? `Study built: ${timestamp(built)}. Medians, measured against SOL.`
      : "Medians, measured against SOL.",
    identity:
      "Historical association does not establish cause. Not financial advice.",
  };
}
