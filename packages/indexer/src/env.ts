export interface IndexerEnv {
  rpcUrl: string;
  coingeckoKey: string | undefined;
  coingeckoTier: "pro" | "demo";
}

export function readEnv(env: NodeJS.ProcessEnv = process.env): IndexerEnv {
  const tier = env.COINGECKO_API_TIER ?? "pro";
  if (tier !== "pro" && tier !== "demo") {
    throw new Error(`COINGECKO_API_TIER must be "pro" or "demo", got "${tier}"`);
  }
  return {
    rpcUrl: env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
    coingeckoKey: env.COINGECKO_API_KEY || undefined,
    coingeckoTier: tier,
  };
}
