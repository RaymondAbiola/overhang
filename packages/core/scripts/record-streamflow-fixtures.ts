// Records real Streamflow accounts from mainnet into test fixtures, so the
// decoder can be checked against Streamflow's own SDK without network access.
// Run: pnpm --filter @overhang/core exec tsx scripts/record-streamflow-fixtures.ts
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { STREAMFLOW_PROGRAM_ID } from "../src/streamflow.ts";

const RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const OUT = new URL("../test/fixtures/streamflow-accounts.json", import.meta.url);

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body = (await res.json()) as { result?: T; error?: unknown };
  if (body.error || body.result === undefined) throw new Error(`${method}: ${JSON.stringify(body.error)}`);
  return body.result;
}

type Slice = { pubkey: string; account: { data: [string, string] } };

// stable pseudo-random order, so a re-run picks the same kind of sample
const rank = (s: string) => createHash("sha256").update(s).digest("hex");

const open = await rpc<Slice[]>("getProgramAccounts", [
  STREAMFLOW_PROGRAM_ID,
  { encoding: "base64", dataSlice: { offset: 688, length: 8 }, filters: [{ memcmp: { offset: 671, bytes: "1" } }] },
]);
const rateChanged = open.filter((a) => Buffer.from(a.account.data[0], "base64").readBigUInt64LE(0) !== 0n);
const closed = await rpc<Slice[]>("getProgramAccounts", [
  STREAMFLOW_PROGRAM_ID,
  { encoding: "base64", dataSlice: { offset: 0, length: 0 }, filters: [{ memcmp: { offset: 671, bytes: "2" } }] },
]);

const pick = (xs: Slice[], n: number) => [...xs].sort((a, b) => (rank(a.pubkey) < rank(b.pubkey) ? -1 : 1)).slice(0, n);
const ids = [
  ...pick(open, 30).map((a) => a.pubkey),
  ...pick(rateChanged, 8).map((a) => a.pubkey),
  ...pick(closed, 4).map((a) => a.pubkey),
];

const accounts: { id: string; data: string }[] = [];
for (let i = 0; i < ids.length; i += 100) {
  const chunk = ids.slice(i, i + 100);
  const res = await rpc<{ value: ({ data: [string, string] } | null)[] }>("getMultipleAccounts", [chunk, { encoding: "base64" }]);
  res.value.forEach((acc, j) => {
    if (acc) accounts.push({ id: chunk[j]!, data: acc.data[0] });
  });
}

writeFileSync(
  OUT,
  JSON.stringify({ recordedAt: new Date().toISOString(), rpc: "mainnet-beta", program: STREAMFLOW_PROGRAM_ID, accounts }, null, 1) + "\n",
);
console.log(`open ${open.length}, rate-changed ${rateChanged.length}, closed ${closed.length}; recorded ${accounts.length}`);
