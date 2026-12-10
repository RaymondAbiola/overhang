import type { Pressure } from "@overhang/core";
import type { RankingSort } from "./home-data";
import { RANKING_PRESETS } from "./home-data";
import { DAY } from "./lib";
import type { ChartHorizon } from "./token-data";

export interface ViewState {
  horizon: 7 | 30 | 90;
  pressure: Pressure | "all";
  sort: RankingSort;
  ascending: boolean;
  day: number | null;
  chart: ChartHorizon;
}

export function routePath(hash: string) {
  return hash.replace(/^#/, "").split("?")[0]!.replace(/\/$/, "") || "/";
}

export const isoDay = (day: number) =>
  new Date(day * DAY * 1000).toISOString().slice(0, 10);

export function parseViewState(hash: string, start?: number): ViewState {
  const params = new URLSearchParams(hash.split("?").slice(1).join("?"));
  // Ambiguous repeated parameters are ignored, just like invalid values.
  const value = (key: string) =>
    params.getAll(key).length === 1 ? params.get(key) : null;
  const windowValue = value("window");
  const horizon = windowValue === "7" ? 7 : windowValue === "90" ? 90 : 30;
  const pressure = value("pressure");
  const preset = RANKING_PRESETS.find((item) => item.sort === value("preset"));
  const sort = value("sort");
  const validSort = [
    "pressure",
    "volume",
    "liquidity",
    "amount",
    "usd",
    "cliff",
  ].includes(sort ?? "");
  const order = value("order");
  const chart = value("chart");
  const date = value("date");
  const parsedDay =
    date && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? Date.parse(`${date}T00:00:00Z`) / (DAY * 1000)
      : Number.NaN;
  const day =
    Number.isInteger(parsedDay) &&
    (start == null || (parsedDay >= start && parsedDay < start + horizon)) &&
    isoDay(parsedDay) === date
      ? parsedDay
      : null;
  return {
    horizon,
    pressure:
      pressure === "heavy" || pressure === "notable" || pressure === "light"
        ? pressure
        : "all",
    sort: validSort ? (sort as RankingSort) : (preset?.sort ?? "usd"),
    ascending:
      order === "asc"
        ? true
        : order === "desc"
          ? false
          : (preset?.ascending ?? false),
    day,
    chart: chart === "30" ? 30 : chart === "90" ? 90 : 365,
  };
}

export function viewHash(path: string, state: ViewState) {
  const params = new URLSearchParams({
    window: String(state.horizon),
    pressure: state.pressure,
  });
  const preset = RANKING_PRESETS.find(
    (item) => item.sort === state.sort && item.ascending === state.ascending,
  );
  if (preset) params.set("preset", preset.sort);
  else {
    params.set("sort", state.sort);
    params.set("order", state.ascending ? "asc" : "desc");
  }
  if (state.day != null) params.set("date", isoDay(state.day));
  if (state.chart !== 365) params.set("chart", String(state.chart));
  return `#${path}?${params}`;
}
