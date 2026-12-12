import { describe, expect, it } from "vitest";
import type { TokenRow } from "@overhang/core";
import { rankingPage } from "./use-phone";
import {
  bucketDays,
  withArticle,
  calendarFile,
  csv,
  date,
  DAY,
  isSolanaAddress,
  liquidityShare,
  logPercent,
  metrics,
  missing,
  money,
  number,
  OUT_OF_RANGE_DATE,
  percent,
  pressureOf,
  price,
  ratio,
  timestamp,
} from "./lib";

describe("formatting real market edge cases", () => {
  it("distinguishes unavailable, zero and tiny nonzero values", () => {
    expect(money(null)).toBe("Not available");
    expect(money(Number.NaN)).toBe("Not available");
    expect(money(0)).toMatch(/0/);
    expect(money(0.000001)).toBe("<$0.01");
    expect(number(0.002)).toBe("<1");
    expect(number(0)).toBe("0");
    expect(percent(null)).toBe("Not available");
    expect(price(0.002466764212)).toContain("0.002467");
    expect(price(null)).toBe("Not available");
  });
  it("converts log returns before displaying percentage returns", () => {
    expect(logPercent(Math.log(0.75))).toBe(percent(-0.25));
    expect(logPercent(null)).toBe("Not available");
  });
});

describe("horizon pressure", () => {
  it("uses either volume or liquidity at inclusive thresholds", () => {
    expect(pressureOf(5, 0)).toBe("heavy");
    expect(pressureOf(0, 0.5)).toBe("heavy");
    expect(pressureOf(1, 0)).toBe("notable");
    expect(pressureOf(0, 0.1)).toBe("notable");
    expect(pressureOf(0.99, 0.099)).toBe("light");
    expect(pressureOf(null, null)).toBeNull();
  });
  it("recomputes the ratio for the selected horizon and keeps missing denominators unknown", () => {
    const token = {
      next7d: 2,
      next7dUsd: 20,
      next30d: 100,
      next30dUsd: 1000,
      next90d: 400,
      next90dUsd: 4000,
      volume24hUsd: 200,
      liquidityUsd: 4000,
    } as TokenRow;
    expect(metrics(token, 7).pressure).toBe("light");
    expect(metrics(token, 30).pressure).toBe("heavy");
    expect(metrics({ ...token, volume24hUsd: 0 }, 7).volume).toBeNull();
  });
});

describe("weekly release buckets", () => {
  it("fills missing weeks, preserves totals and excludes dates outside the window", () => {
    const rows = bucketDays(
      [
        { day: 100, cliff: 4, linear: 2, locks: 1 },
        { day: 106, cliff: 3, linear: 1, locks: 1 },
        { day: 114, cliff: 8, linear: 0, locks: 1 },
        { day: 121, cliff: 100, linear: 0, locks: 1 },
      ],
      100,
      21,
      7,
    );
    expect(rows).toHaveLength(3);
    expect(rows[0]?.cliff).toBe(7);
    expect(rows[1]?.cliff).toBe(0);
    expect(rows.reduce((sum, row) => sum + row.cliff, 0)).toBe(15);
  });
});

describe("wallet address validation", () => {
  it("accepts real 32-byte addresses and rejects invalid base58 length or characters", () => {
    expect(isSolanaAddress("11111111111111111111111111111111")).toBe(true);
    expect(isSolanaAddress("So11111111111111111111111111111111111111112")).toBe(
      true,
    );
    expect(isSolanaAddress("z".repeat(44))).toBe(false);
    expect(isSolanaAddress("0".repeat(32))).toBe(false);
    expect(isSolanaAddress("../summary.json")).toBe(false);
  });
});

describe("portable evidence downloads", () => {
  it("quotes CSV and protects untrusted token symbols from spreadsheet formulas", () => {
    expect(
      csv(
        [{ symbol: "=SUM(1,2)", value: -0.2, name: 'A "token"' }],
        ["symbol", "value", "name"],
      ),
    ).toContain('"\'=SUM(1,2)","-0.2","A ""token"""');
    expect(csv([], ["mint", "full"])).toBe('"mint","full"');
  });
  it("writes an all-day UTC event with escaped text and byte-safe folded lines", () => {
    const content = calendarFile(
      "So11111111111111111111111111111111111111112",
      "A,B;C",
      20000,
      100,
      "2026-12-10T15:23:54.000Z",
    );
    expect(content).toContain("DTSTART;VALUE=DATE:20241004");
    expect(content).toContain("DTEND;VALUE=DATE:20241005");
    expect(content).toContain("SUMMARY:A\\,B\\;C cliff unlock");
    const hostile = calendarFile("M", "X\rDTSTART:19700101\nY", 20_000, 1, "2026-12-10T00:00:00.000Z");
    expect(hostile.replaceAll("\r\n", "")).not.toContain("\r");
    expect(hostile.replaceAll("\r\n", "\n").split("\n").filter((l) => l.startsWith("DTSTART")).length).toBe(1);
    expect(content).toContain("DTSTAMP:20261210T152354Z");
    expect(
      content
        .split("\r\n")
        .every((line) => new TextEncoder().encode(line).length <= 75),
    ).toBe(true);
  });
});

describe("pressure ratio formatting", () => {
  it("keeps decimals below one instead of hiding them as <1", () => {
    expect(ratio(0.95)).toBe(new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(0.95));
    expect(ratio(0.004)).toBe("<0.01");
    expect(ratio(341.2)).toBe("341");
    expect(ratio(null)).toBe(missing);
  });

  it("shows liquidity share as a percentage up to 100% and a multiple beyond it", () => {
    expect(liquidityShare(0.892)).toBe(percent(0.892));
    expect(liquidityShare(47.084)).toBe(`${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(47.084)}×`);
  });
});

describe("ranking page size", () => {
  it("starts phones on fewer, taller cards and desktops on the full table", () => {
    expect(rankingPage(true)).toEqual({ first: 5, more: 10 });
    expect(rankingPage(false)).toEqual({ first: 15, more: 30 });
  });
});

describe("dates from lock contracts", () => {
  it("formats out-of-range on-chain times as text instead of throwing", () => {
    // real cliff times from the ROOM and apelink locks in the 10 Dec 2026 snapshot
    for (const seconds of [809_515_294_771_598, 2_592_001_789_171_546]) {
      expect(() => date(seconds / DAY)).not.toThrow();
      expect(date(seconds / DAY)).toBe(OUT_OF_RANGE_DATE);
      expect(timestamp(seconds)).toBe(OUT_OF_RANGE_DATE);
    }
    expect(date(Number.NaN)).toBe(OUT_OF_RANGE_DATE);
    expect(date(20_800)).not.toBe(OUT_OF_RANGE_DATE);
  });
});

it("picks the article by how a number is said", () => {
  expect(withArticle("8.9%")).toBe("an 8.9%");
  expect(withArticle("80.0%")).toBe("an 80.0%");
  expect(withArticle("11.0%")).toBe("an 11.0%");
  expect(withArticle("18%")).toBe("an 18%");
  expect(withArticle("1.5%")).toBe("a 1.5%");
  expect(withArticle("110.2%")).toBe("a 110.2%");
  expect(withArticle("13.0%")).toBe("a 13.0%");
});
