import type { DayRow, Pressure, TokenDetail, TokenRow } from "@overhang/core";
import { DAY, metrics, pressureOf } from "./lib";
import { relativePressure, usableRatio } from "./pressure-data";

export const MIN_CLIFF_USD = 1_000;

export interface UpcomingCliff extends DayRow {
  token: TokenRow;
  usd: number;
  daysOfVolume: number | null;
}

export type RankingSort =
  "pressure" | "volume" | "liquidity" | "amount" | "usd" | "cliff";
export const RANKING_PRESETS = [
  { label: "Largest dollar release", sort: "usd", ascending: false },
  { label: "Highest relative pressure", sort: "pressure", ascending: false },
  { label: "Next cliff", sort: "cliff", ascending: true },
] as const;

export function rankedTokens(
  tokens: TokenRow[],
  start: number,
  horizon: 7 | 30 | 90,
  pressure: Pressure | "all" = "all",
  sort: RankingSort = "usd",
  ascending = false,
) {
  const nextCliffs = new Map<string, UpcomingCliff>();
  for (const cliff of upcomingCliffs(tokens, start, horizon)) {
    if (!nextCliffs.has(cliff.token.mint))
      nextCliffs.set(cliff.token.mint, cliff);
  }
  return tokens
    .filter(
      (token) =>
        token.reliable &&
        token.flags.length === 0 &&
        token.priceUsd != null &&
        Number.isFinite(token.priceUsd) &&
        token.priceUsd > 0,
    )
    .map((token) => {
      const context = metrics(token, horizon);
      const volume = usableRatio(context.volume) ? context.volume : null;
      const liquidity = usableRatio(context.liquidity)
        ? context.liquidity
        : null;
      return {
        token,
        ...context,
        volume,
        liquidity,
        pressure: pressureOf(volume, liquidity),
        score: relativePressure(volume, liquidity),
        nextCliff: nextCliffs.get(token.mint) ?? null,
      };
    })
    .filter(
      (row) =>
        Number.isFinite(row.amount) &&
        row.amount > 0 &&
        row.usd != null &&
        Number.isFinite(row.usd) &&
        row.usd >= 0 &&
        (pressure === "all" || row.pressure === pressure),
    )
    .sort((a, b) => {
      const value = (row: typeof a) =>
        sort === "pressure"
          ? row.score
          : sort === "cliff"
            ? (row.nextCliff?.day ?? null)
            : row[sort];
      const av = value(a),
        bv = value(b);
      if (av == null && bv != null) return 1;
      if (bv == null && av != null) return -1;
      return (
        (av != null && bv != null ? (ascending ? 1 : -1) * (av - bv) : 0) ||
        (b.usd ?? 0) - (a.usd ?? 0) ||
        a.token.mint.localeCompare(b.token.mint)
      );
    });
}

export function upcomingCliffs(
  tokens: TokenRow[],
  start: number,
  horizon: 7 | 30 | 90,
  pressure: Pressure | "all" = "all",
): UpcomingCliff[] {
  return tokens
    .flatMap((token) => {
      const price = token.priceUsd;
      if (
        !token.reliable ||
        token.flags.length > 0 ||
        price == null ||
        !Number.isFinite(price) ||
        price <= 0 ||
        (pressure !== "all" && metrics(token, horizon).pressure !== pressure)
      )
        return [];

      return token.days.flatMap((day) => {
        const usd = day.cliff * price;
        if (
          day.day < start ||
          day.day >= start + horizon ||
          day.cliff <= 0 ||
          !Number.isFinite(usd) ||
          usd < MIN_CLIFF_USD
        )
          return [];
        return [
          {
            ...day,
            token,
            usd,
            daysOfVolume:
              Number.isFinite(token.volume24hUsd) && token.volume24hUsd > 0
                ? usd / token.volume24hUsd
                : null,
          },
        ];
      });
    })
    .sort(
      (a, b) =>
        a.day - b.day ||
        b.usd - a.usd ||
        a.token.mint.localeCompare(b.token.mint),
    );
}

export function heaviestCliff(tokens: TokenRow[], start: number) {
  return upcomingCliffs(tokens, start, 30)
    .filter(
      (cliff): cliff is UpcomingCliff & { daysOfVolume: number } =>
        cliff.daysOfVolume !== null && Number.isFinite(cliff.daysOfVolume),
    )
    .sort(
      (a, b) =>
        b.daysOfVolume - a.daysOfVolume ||
        a.day - b.day ||
        a.token.mint.localeCompare(b.token.mint),
    )[0];
}

export function cliffContext(cliff: UpcomingCliff) {
  const { liquidityUsd, next30d, supplyShare30 } = cliff.token;
  const multiple =
    Number.isFinite(liquidityUsd) && liquidityUsd > 0
      ? cliff.usd / liquidityUsd
      : null;
  const derivedSupply =
    supplyShare30 != null &&
    Number.isFinite(supplyShare30) &&
    supplyShare30 > 0 &&
    Number.isFinite(next30d) &&
    next30d > 0
      ? next30d / supplyShare30
      : null;
  const totalSupply =
    derivedSupply != null && Number.isFinite(derivedSupply) && derivedSupply > 0
      ? derivedSupply
      : null;
  const share = totalSupply != null ? cliff.cliff / totalSupply : null;
  return {
    liquidityMultiple:
      multiple != null && Number.isFinite(multiple) && multiple > 0
        ? multiple
        : null,
    totalSupply,
    supplyShare:
      share != null && Number.isFinite(share) && share > 0 ? share : null,
    exceedsLiquidity:
      Number.isFinite(cliff.usd) &&
      Number.isFinite(liquidityUsd) &&
      liquidityUsd >= 0 &&
      cliff.usd > liquidityUsd,
  };
}

export function isSelfLockedRelease(
  cliff: UpcomingCliff,
  detail: TokenDetail,
): boolean {
  if (
    detail.token.mint !== cliff.token.mint ||
    !detail.token.reliable ||
    detail.token.flags.length > 0 ||
    detail.locksTotal !== detail.locks.length ||
    cliff.locks <= 0
  )
    return false;
  const matchingDay = detail.token.days.find((row) => row.day === cliff.day);
  if (
    !matchingDay ||
    matchingDay.cliff !== cliff.cliff ||
    matchingDay.locks !== cliff.locks
  )
    return false;
  const releasing = detail.locks.filter(
    (lock) =>
      lock.nextRelease != null &&
      Number.isFinite(lock.nextRelease.amount) &&
      lock.nextRelease.amount > 0 &&
      Math.floor(lock.nextRelease.time / DAY) === cliff.day,
  );
  // Matching the schedule's count prevents a partial set of next releases from proving the claim.
  return (
    releasing.length === cliff.locks &&
    new Set(releasing.map((lock) => lock.id)).size === releasing.length &&
    releasing.every((lock) => !!lock.funder && lock.funder === lock.recipient)
  );
}
