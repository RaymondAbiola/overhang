import type { DayRow, TokenDetail, TokenRow } from "@overhang/core";
import { MIN_CLIFF_USD as MIN_RELEASE_USD } from "./home-data";
import { bucketDays } from "./lib";

export { MIN_RELEASE_USD };
export const INITIAL_LOCK_ROWS = 5;
export type ChartHorizon = 30 | 90 | 365;
export interface ScheduleRow extends DayRow {
  endDay: number;
}

export const usableMarket = (token: TokenRow) =>
  token.reliable &&
  token.flags.length === 0 &&
  token.priceUsd != null &&
  Number.isFinite(token.priceUsd) &&
  token.priceUsd > 0;

const ratio = (value: number, denominator: number) => {
  const result = value / denominator;
  return Number.isFinite(denominator) &&
    denominator > 0 &&
    Number.isFinite(result)
    ? result
    : null;
};

export function nextMeaningfulRelease(detail: TokenDetail, start: number) {
  const { token } = detail;
  const price = token.priceUsd;
  if (!usableMarket(token) || price == null) return null;
  const row = detail.year
    .filter((day) => {
      const amount = day.cliff + day.linear;
      const usd = amount * price;
      return (
        day.day >= start &&
        day.day < start + 365 &&
        Number.isFinite(day.cliff) &&
        day.cliff >= 0 &&
        Number.isFinite(day.linear) &&
        day.linear >= 0 &&
        Number.isFinite(usd) &&
        usd >= MIN_RELEASE_USD
      );
    })
    .sort((a, b) => a.day - b.day)[0];
  if (!row) return null;
  const amount = row.cliff + row.linear;
  const usd = amount * price;
  return {
    ...row,
    amount,
    usd,
    daysOfVolume: ratio(usd, token.volume24hUsd),
    liquidityMultiple: ratio(usd, token.liquidityUsd),
    exceedsLiquidity:
      Number.isFinite(token.liquidityUsd) &&
      token.liquidityUsd >= 0 &&
      usd > token.liquidityUsd,
  };
}

export function releaseSchedule(
  days: DayRow[],
  start: number,
  horizon: ChartHorizon,
) {
  const width = horizon === 30 ? 1 : 7;
  const rows: ScheduleRow[] = bucketDays(days, start, horizon, width).map(
    (row) => ({
      ...row,
      endDay: Math.min(row.day + width, start + horizon) - 1,
    }),
  );
  return { rows, width };
}
