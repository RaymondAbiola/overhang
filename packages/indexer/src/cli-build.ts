// Builds a full snapshot: scans both lock programs, prices with Coingecko, runs the study.
// Usage: pnpm --filter @overhang/indexer build-snapshot [outDir] [--no-study]
import { resolve } from "node:path";
import { CoingeckoData } from "./coingecko.ts";
import { readEnv } from "./env.ts";
import { runPipeline } from "./pipeline.ts";

const args = process.argv.slice(2);
const outDir = resolve(args.find((a) => !a.startsWith("--")) ?? "../../.data/snapshot");
const env = readEnv();
if (!env.coingeckoKey) throw new Error("COINGECKO_API_KEY is not set (see .env.example)");

const cg = new CoingeckoData({ apiKey: env.coingeckoKey, tier: env.coingeckoTier, cacheDir: resolve("../../.data/cache") });
const t0 = performance.now();
const summary = await runPipeline({
  rpcUrl: env.rpcUrl,
  cg,
  outDir,
  study: !args.includes("--no-study"),
  log: (m) => console.log(`[${((performance.now() - t0) / 1000).toFixed(0)}s] ${m}`),
});
console.log(JSON.stringify({ coverage: summary.coverage, headline: summary.headline, calls: summary.coingeckoCalls }, null, 1));
console.log(`wrote ${outDir}`);
