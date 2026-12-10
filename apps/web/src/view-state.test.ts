import { describe, expect, it } from "vitest";
import { isoDay, parseViewState, routePath, viewHash } from "./view-state";
import type { ViewState } from "./view-state";

const start = Date.parse("2026-12-10T00:00:00Z") / 86400000;
const defaults: ViewState = {
  horizon: 30,
  pressure: "all",
  sort: "usd",
  ascending: false,
  day: null,
  chart: 365,
};

describe("shared view hashes", () => {
  it("keeps the existing defaults for unannotated links", () => {
    expect(parseViewState("#/", start)).toEqual(defaults);
    expect(parseViewState("#/study", start)).toEqual(defaults);
  });

  it("retains a real date during summary loading, then checks its snapshot bounds", () => {
    const hash = "#/study?date=2026-12-10";
    expect(parseViewState(hash).day).toBe(start);
    expect(parseViewState(hash, start).day).toBe(start);
    expect(parseViewState(hash, start + 1).day).toBeNull();
    expect(parseViewState("#/study?date=2026-02-30").day).toBeNull();
  });
  it("separates the route from parameters, including trailing slashes", () => {
    expect(routePath("#/study/?window=90")).toBe("/study");
    expect(routePath("#/token/mint?window=7")).toBe("/token/mint");
    expect(routePath("")).toBe("/");
    expect(routePath("#/?pressure=heavy")).toBe("/");
  });

  it("restores every preset and window on home, token and study", () => {
    for (const path of ["/", "/study", "/token/mint"]) {
      for (const horizon of [7, 30, 90] as const) {
        for (const sort of ["usd", "pressure", "cliff"] as const) {
          const state = {
            ...defaults,
            horizon,
            pressure: "heavy" as const,
            sort,
            ascending: sort === "cliff",
            day: start + horizon - 1,
            chart: 30 as const,
          };
          const hash = viewHash(path, state);
          expect(routePath(hash)).toBe(path);
          expect(parseViewState(hash, start)).toEqual(state);
        }
      }
    }
  });

  it("also retains manual sorting and each pressure level and token range", () => {
    for (const sort of [
      "usd",
      "volume",
      "liquidity",
      "amount",
      "pressure",
      "cliff",
    ] as const) {
      for (const ascending of [true, false]) {
        for (const pressure of ["all", "heavy", "notable", "light"] as const) {
          for (const chart of [30, 90, 365] as const) {
            const state = { ...defaults, sort, ascending, pressure, chart };
            expect(parseViewState(viewHash("/", state), start)).toEqual(state);
          }
        }
      }
    }
  });

  it("ignores bad parameters independently while keeping valid settings", () => {
    expect(
      parseViewState(
        "#/study?window=90&pressure=HEAVY&preset=cliff&chart=7&date=nonsense&unknown=anything",
        start,
      ),
    ).toEqual({ ...defaults, horizon: 90, sort: "cliff", ascending: true });
    for (const value of [
      "",
      "NaN",
      "Infinity",
      "-7",
      "7.0",
      "030",
      "365",
      "7junk",
      "%ZZ",
      "%00",
      "%3Cscript%3E",
    ]) {
      expect(
        parseViewState(
          `#/?window=${value}&pressure=${value}&preset=${value}&sort=${value}&order=${value}&chart=${value}&date=${value}`,
          start,
        ),
      ).toEqual(defaults);
    }
  });

  it("rejects ambiguous duplicate values without discarding unrelated valid ones", () => {
    expect(
      parseViewState(
        "#/?window=7&window=90&pressure=light&preset=cliff&preset=usd&sort=volume&sort=amount&order=asc&order=desc&chart=30&chart=90&date=2026-12-10&date=2026-12-11",
        start,
      ),
    ).toEqual({ ...defaults, pressure: "light" });
  });

  it("requires a real UTC calendar date inside the selected snapshot window", () => {
    for (const offset of [0, 6]) {
      expect(
        parseViewState(`#/?window=7&date=${isoDay(start + offset)}`, start).day,
      ).toBe(start + offset);
    }
    for (const date of [
      isoDay(start - 1),
      isoDay(start + 7),
      "2026-12-1",
      "2026-12-10T00:00:00Z",
      "9999-12-10",
    ]) {
      expect(parseViewState(`#/?window=7&date=${date}`, start).day).toBeNull();
    }
    const feb = Date.parse("2028-02-01T00:00:00Z") / 86400000;
    expect(parseViewState("#/?date=2028-02-29", feb).day).toBe(feb + 28);
    expect(parseViewState("#/?date=2028-02-30", feb).day).toBeNull();
    expect(parseViewState("#/?date=2027-02-29", feb - 365).day).toBeNull();
  });

  it("ignores dates that have aged out after a snapshot refresh", () => {
    const hash = viewHash("/", {
      ...defaults,
      day: start,
      pressure: "notable",
    });
    expect(parseViewState(hash, start + 1)).toEqual({
      ...defaults,
      pressure: "notable",
    });
  });
});
