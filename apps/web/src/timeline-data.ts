import type { Pressure, TokenRow } from "@overhang/core";
import { metrics } from "./lib";

export interface DailyTokenRelease {
  token: TokenRow;
  cliff: number;
  gradual: number;
  cliffUsd: number;
  gradualUsd: number;
  usd: number;
}

export interface ReleaseDay {
  day: number;
  cliffUsd: number;
  gradualUsd: number;
  usd: number;
  tokens: DailyTokenRelease[];
}

export function dailyReleases(
  tokens: TokenRow[],
  start: number,
  horizon: 7 | 30 | 90,
  pressure: Pressure | "all" = "all",
): ReleaseDay[] {
  const days = Array.from(
    { length: horizon },
    () => new Map<string, DailyTokenRelease>(),
  );
  for (const token of tokens) {
    const price = token.priceUsd;
    if (
      !token.reliable ||
      token.flags.length ||
      price == null ||
      !Number.isFinite(price) ||
      price <= 0 ||
      (pressure !== "all" && metrics(token, horizon).pressure !== pressure)
    )
      continue;
    for (const row of token.days) {
      if (
        !Number.isInteger(row.day) ||
        row.day < start ||
        row.day >= start + horizon ||
        !Number.isFinite(row.cliff) ||
        row.cliff < 0 ||
        !Number.isFinite(row.linear) ||
        row.linear < 0 ||
        row.cliff + row.linear <= 0
      )
        continue;
      const cliffUsd = row.cliff * price,
        gradualUsd = row.linear * price;
      if (!Number.isFinite(cliffUsd + gradualUsd)) continue;
      const bucket = days[row.day - start]!;
      const entry = bucket.get(token.mint) ?? {
        token,
        cliff: 0,
        gradual: 0,
        cliffUsd: 0,
        gradualUsd: 0,
        usd: 0,
      };
      entry.cliff += row.cliff;
      entry.gradual += row.linear;
      entry.cliffUsd += cliffUsd;
      entry.gradualUsd += gradualUsd;
      entry.usd = entry.cliffUsd + entry.gradualUsd;
      bucket.set(token.mint, entry);
    }
  }
  return days.map((bucket, index) => {
    const entries = [...bucket.values()].sort(
      (a, b) => b.usd - a.usd || a.token.mint.localeCompare(b.token.mint),
    );
    const cliffUsd = entries.reduce((sum, entry) => sum + entry.cliffUsd, 0);
    const gradualUsd = entries.reduce(
      (sum, entry) => sum + entry.gradualUsd,
      0,
    );
    return {
      day: start + index,
      cliffUsd,
      gradualUsd,
      usd: cliffUsd + gradualUsd,
      tokens: entries,
    };
  });
}

export function largestReleaseDays(days: ReleaseDay[]) {
  return days
    .filter((day) => day.usd > 0)
    .sort((a, b) => b.usd - a.usd || a.day - b.day)
    .slice(0, 3);
}
