// Live check of the Coingecko client on a few known mints. Prints parsed fields only.
import { CoingeckoData } from "./coingecko.ts";
import { readEnv } from "./env.ts";

const env = readEnv();
if (!env.coingeckoKey) throw new Error("COINGECKO_API_KEY is not set");
const cg = new CoingeckoData({ apiKey: env.coingeckoKey, tier: env.coingeckoTier });

const mints = {
  KMNO: "KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS",
  STREAM: "STREAMribRwybYpMmSYoCsQUdr6MZNXEqHgm7p1gu9M",
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  JitoSOL: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn",
};
const markets = await cg.tokenMarkets(Object.values(mints));
for (const [name, m] of Object.entries(mints)) {
  const t = markets.get(m);
  const info = await cg.tokenInfo(m);
  console.log(name, t ? { symbol: t.symbol, decimals: t.decimals, price: t.priceUsd, vol24: Math.round(t.volume24hUsd), liq: Math.round(t.liquidityUsd), coin: t.coingeckoCoinId } : "no market",
    info ? { categories: info.categories, gt: info.gtCategoryIds, holders: info.holders } : "no info");
}
const candles = await cg.dailyCandles(mints.STREAM, Math.floor(Date.now() / 1000));
console.log("STREAM daily candles", candles.length, "first", new Date(candles[0]!.t * 1000).toISOString().slice(0, 10), "last", new Date(candles.at(-1)!.t * 1000).toISOString().slice(0, 10));
console.log("calls", cg.calls);
