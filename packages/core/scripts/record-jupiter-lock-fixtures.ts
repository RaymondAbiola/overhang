// Records real Jupiter Lock VestingEscrow accounts from mainnet into test fixtures.
// Run: pnpm --filter @overhang/core exec tsx scripts/record-jupiter-lock-fixtures.ts
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { JUPITER_LOCK_PROGRAM_ID, VESTING_ESCROW_DISCRIMINATOR_B58 } from "../src/jupiterLock.ts";

const RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const OUT = new URL("../test/fixtures/jupiter-lock-accounts.json", import.meta.url);

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  // the public RPC sometimes drops the socket right after a large response
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(RPC, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      const body = (await res.json()) as { result?: T; error?: unknown };
      if (body.error || body.result === undefined) throw new Error(`${method}: ${JSON.stringify(body.error)}`);
      return body.result;
    } catch (err) {
      if (attempt >= 4) throw err;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

type Slice = { pubkey: string; account: { data: [string, string] } };
const rank = (s: string) => createHash("sha256").update(s).digest("hex");
const byRank = (a: Slice, b: Slice) => (rank(a.pubkey) < rank(b.pubkey) ? -1 : 1);

// cliff_time .. cancelled_at (offsets 144..208)
const all = await rpc<Slice[]>("getProgramAccounts", [
  JUPITER_LOCK_PROGRAM_ID,
  { encoding: "base64", dataSlice: { offset: 144, length: 64 }, filters: [{ memcmp: { offset: 0, bytes: VESTING_ESCROW_DISCRIMINATOR_B58 } }] },
]);
const now = BigInt(Math.floor(Date.now() / 1000));
const rows = all.map((a) => {
  const d = Buffer.from(a.account.data[0], "base64");
  const u = (o: number) => d.readBigUInt64LE(o);
  const total = u(16) + u(24) * u(32);
  return { a, cliff: u(0), claimed: u(40), total, cancelled: u(56) };
});

const take = (pred: (r: (typeof rows)[number]) => boolean, n: number) =>
  rows.filter(pred).map((r) => r.a).sort(byRank).slice(0, n).map((a) => a.pubkey);

const ids = [
  ...take((r) => r.cancelled === 0n, 24),
  ...take((r) => r.cancelled === 0n && r.cliff > now, 8),
  ...take((r) => r.cancelled === 0n && r.claimed > 0n && r.claimed < r.total, 8),
  ...take((r) => r.cancelled === 0n && r.total > 0n && r.claimed === r.total, 4),
  ...take((r) => r.cancelled !== 0n, 4),
];
const unique = [...new Set(ids)];

const accounts: { id: string; data: string }[] = [];
for (let i = 0; i < unique.length; i += 100) {
  const chunk = unique.slice(i, i + 100);
  const res = await rpc<{ value: ({ data: [string, string] } | null)[] }>("getMultipleAccounts", [chunk, { encoding: "base64" }]);
  res.value.forEach((acc, j) => {
    if (acc) accounts.push({ id: chunk[j]!, data: acc.data[0] });
  });
}

writeFileSync(
  OUT,
  JSON.stringify(
    { recordedAt: new Date().toISOString(), recordedAtUnix: Number(now), rpc: "mainnet-beta", program: JUPITER_LOCK_PROGRAM_ID, accounts },
    null,
    1,
  ) + "\n",
);
console.log(`escrows ${all.length}, cancelled ${rows.filter((r) => r.cancelled !== 0n).length}; recorded ${accounts.length}`);
