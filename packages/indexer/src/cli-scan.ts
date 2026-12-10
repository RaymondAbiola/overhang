// Full scan of both lock programs against a real RPC. Prints counts only.
import { readEnv } from "./env.ts";
import { scanJupiterLock, scanStreamflow } from "./scan.ts";

const env = readEnv();
const now = BigInt(Math.floor(Date.now() / 1000));

for (const [name, scan] of [
  ["Streamflow", scanStreamflow],
  ["Jupiter Lock", scanJupiterLock],
] as const) {
  const t0 = performance.now();
  const r = await scan(env.rpcUrl, now);
  const mints = new Set(r.live.map((x) => x.mint)).size;
  const skipped = r.skipped.map((s) => `${s.reason} ${s.count}`).join(", ");
  console.log(`${name}: scanned ${r.scanned}, live ${r.live.length} across ${mints} mints (${skipped}) in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
}
