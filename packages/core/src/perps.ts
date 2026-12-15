// Perpetual futures markets for a token, from Coingecko's derivatives data.
// Markets are matched by Coingecko coin ID only, never by ticker symbol, because
// long-tail symbols collide; a token without a coin ID gets no perp data at all.

export interface PerpTicker {
  exchange: string;
  symbol: string;
  coinId: string | null;
  contractType: string;
  url: string | null;
  openInterestUsd: number | null;
  volume24hUsd: number | null;
  lastTraded: number | null;
  expiredAt: number | null;
}

export interface PerpMarket {
  exchange: string;
  symbol: string;
  url: string | null;
  openInterestUsd: number | null;
  volume24hUsd: number | null;
}

export interface PerpSummary {
  markets: number;
  exchanges: number;
  openInterestUsd: number;
  volume24hUsd: number;
  top: PerpMarket[];
}

// a market that has not traded for two days, or had no volume, is not a place to hedge
export const PERP_MAX_IDLE_SECONDS = 2 * 86_400;
export const PERP_TOP_MARKETS = 5;

// Links come from the API, so only plain web addresses are kept.
export const safeUrl = (u: string | null | undefined): string | null => {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
};

const positive = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);

export function summarizePerps(tickers: PerpTicker[], nowUnix: number): Map<string, PerpSummary> {
  const byCoin = new Map<string, PerpTicker[]>();
  for (const t of tickers) {
    if (!t.coinId || t.contractType !== "perpetual" || t.expiredAt) continue;
    if (!t.lastTraded || nowUnix - t.lastTraded > PERP_MAX_IDLE_SECONDS) continue;
    if (positive(t.volume24hUsd) === 0) continue;
    (byCoin.get(t.coinId) ?? byCoin.set(t.coinId, []).get(t.coinId)!).push(t);
  }
  const out = new Map<string, PerpSummary>();
  for (const [coin, ts] of byCoin) {
    const ranked = [...ts].sort(
      (a, b) => positive(b.openInterestUsd) - positive(a.openInterestUsd) || positive(b.volume24hUsd) - positive(a.volume24hUsd),
    );
    out.set(coin, {
      markets: ts.length,
      exchanges: new Set(ts.map((t) => t.exchange)).size,
      openInterestUsd: ts.reduce((s, t) => s + positive(t.openInterestUsd), 0),
      volume24hUsd: ts.reduce((s, t) => s + positive(t.volume24hUsd), 0),
      top: ranked.slice(0, PERP_TOP_MARKETS).map((t) => ({
        exchange: t.exchange,
        symbol: t.symbol,
        url: safeUrl(t.url),
        openInterestUsd: t.openInterestUsd,
        volume24hUsd: t.volume24hUsd,
      })),
    });
  }
  return out;
}
