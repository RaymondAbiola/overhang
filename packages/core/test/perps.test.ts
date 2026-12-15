import { describe, expect, it } from "vitest";
import { type PerpTicker, safeUrl, summarizePerps } from "../src/perps.ts";

const NOW = 1_800_000_000;
const t = (over: Partial<PerpTicker>): PerpTicker => ({
  exchange: "Gate (Futures)", symbol: "CARDS_USDT", coinId: "collector-crypt", contractType: "perpetual",
  url: "https://www.gate.io/futures_trade/USDT/CARDS_USDT", openInterestUsd: 30_000, volume24hUsd: 14_000,
  lastTraded: NOW - 60, expiredAt: null, ...over,
});

describe("summarizePerps", () => {
  it("groups live perpetual markets by coin and ranks them by open interest", () => {
    const s = summarizePerps(
      [
        t({}),
        t({ exchange: "Aster (Futures)", symbol: "CARDS-USDT", openInterestUsd: 46_000, url: "https://www.asterdex.com/en/futures/v1/CARDSUSDT" }),
        t({ exchange: "Gate (Futures)", symbol: "CARDS_USD", openInterestUsd: 1_000 }),
      ],
      NOW,
    ).get("collector-crypt")!;
    expect(s.markets).toBe(3);
    expect(s.exchanges).toBe(2);
    expect(s.openInterestUsd).toBe(77_000);
    expect(s.volume24hUsd).toBe(42_000);
    expect(s.top.map((m) => m.exchange)).toEqual(["Aster (Futures)", "Gate (Futures)", "Gate (Futures)"]);
  });

  it("leaves out markets that are idle, expired, dated futures, volumeless or unmatched", () => {
    const s = summarizePerps(
      [
        t({ lastTraded: NOW - 3 * 86_400 }),
        t({ expiredAt: NOW + 86_400 }),
        t({ contractType: "futures" }),
        t({ volume24hUsd: 0 }),
        t({ coinId: null }),
      ],
      NOW,
    );
    expect(s.size).toBe(0);
  });

  it("keeps only the top five markets but counts them all", () => {
    const many = Array.from({ length: 8 }, (_, i) => t({ symbol: `M${i}`, openInterestUsd: i * 10 }));
    const s = summarizePerps(many, NOW).get("collector-crypt")!;
    expect(s.markets).toBe(8);
    expect(s.top).toHaveLength(5);
    expect(s.top[0]!.symbol).toBe("M7");
  });

  it("drops links that are not plain web addresses", () => {
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("not a url")).toBeNull();
    expect(safeUrl("https://www.binance.com/en/futures/KMNOUSDT")).toBe("https://www.binance.com/en/futures/KMNOUSDT");
    const s = summarizePerps([t({ url: "javascript:alert(1)" })], NOW).get("collector-crypt")!;
    expect(s.top[0]!.url).toBeNull();
  });
});
