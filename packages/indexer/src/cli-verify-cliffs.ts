// Checks computed cliffs against what actually happened on chain. For locks whose
// cliff has passed, it reads the lock account's transactions and finds when the
// recipient first received tokens, then compares that time and amount with ours.
// Needs no API key: only a Solana RPC. Prints a markdown table.
// Usage: pnpm --filter @overhang/indexer verify-cliffs [snapshotDir] [maxLocks]
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import type { SnapshotSummary, TokenDetail } from "@overhang/core";
import { readEnv } from "./env.ts";
import { rpcCall } from "./rpc.ts";

interface TokenBalance {
  mint: string;
  owner?: string;
  uiTokenAmount: { uiAmount: number | null };
}
interface Tx {
  blockTime: number | null;
  meta: { err: unknown; preTokenBalances?: TokenBalance[]; postTokenBalances?: TokenBalance[] } | null;
}

const [dirArg = "../../data/sample", maxArg = "10"] = process.argv.slice(2);
const top = resolve(dirArg);
const summary = JSON.parse(readFileSync(join(top, "summary.json"), "utf8")) as SnapshotSummary;
const dir = join(top, String(summary.asOfUnix), "token");
const url = readEnv().rpcUrl;
const pause = () => new Promise((r) => setTimeout(r, 400));

// recent past cliffs, largest first, at most two per token so the table shows variety
const candidates: { symbol: string; mint: string; source: string; id: string; recipient: string; cliffTime: number; cliffAmount: number }[] = [];
for (const f of readdirSync(dir)) {
  const d = JSON.parse(readFileSync(join(dir, f), "utf8")) as TokenDetail;
  for (const l of d.locks) {
    // skip dust: some locks carry a "cliff" of a fraction of one token
    const real = l.cliffAmount >= 1;
    if (real && l.cliffTime < summary.asOfUnix && summary.asOfUnix - l.cliffTime < 60 * 86_400) {
      candidates.push({ symbol: d.token.symbol, mint: d.token.mint, source: l.source, id: l.id, recipient: l.recipient, cliffTime: l.cliffTime, cliffAmount: l.cliffAmount });
    }
  }
}
candidates.sort((a, b) => b.cliffAmount - a.cliffAmount);
const perToken = new Map<string, number>();
const picked = candidates.filter((c) => {
  const n = perToken.get(c.mint) ?? 0;
  perToken.set(c.mint, n + 1);
  return n < 2;
}).slice(0, Number(maxArg));

const received = (tx: Tx, mint: string, owner: string) => {
  const sum = (bs: TokenBalance[] | undefined) =>
    (bs ?? []).filter((b) => b.mint === mint && b.owner === owner).reduce((s, b) => s + (b.uiTokenAmount.uiAmount ?? 0), 0);
  return sum(tx.meta?.postTokenBalances) - sum(tx.meta?.preTokenBalances);
};
const utc = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ");
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

console.log(`Snapshot ${utc(summary.asOfUnix)} UTC: ${picked.length} locks, the two largest per token, out of ${candidates.length} with a cliff in the 60 days before it.\n`);
console.log("| Token | Lock | Our cliff (UTC) | Our cliff amount | First receipt on chain (UTC) | Amount received | Result | Transaction |");
console.log("| --- | --- | --- | --- | --- | --- | --- | --- |");
const tally = { exact: 0, partial: 0, more: 0, early: 0, unclaimed: 0 };
for (const c of picked) {
  const sigs = await rpcCall<{ signature: string; blockTime: number | null; err: unknown }[]>(url, "getSignaturesForAddress", [c.id, { limit: 100 }]);
  await pause();
  let first: { sig: string; time: number; amount: number } | null = null;
  // oldest first, so the first receipt is found
  for (const s of [...sigs].reverse()) {
    if (s.err || !s.blockTime) continue;
    const tx = await rpcCall<Tx | null>(url, "getTransaction", [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }]);
    await pause();
    if (!tx || tx.meta?.err) continue;
    const got = received(tx, c.mint, c.recipient);
    if (got > 0) {
      first = { sig: s.signature, time: s.blockTime, amount: got };
      break;
    }
  }
  const lockLink = c.source === "streamflow" ? `https://app.streamflow.finance/contract/solana/mainnet/${c.id}` : `https://lock.jup.ag/escrow/${c.id}`;
  const row = [c.symbol, `[${c.id.slice(0, 4)}…${c.id.slice(-4)}](${lockLink})`, utc(c.cliffTime), fmt(c.cliffAmount)];
  if (first) {
    const minutes = Math.round((first.time - c.cliffTime) / 60);
    const close = Math.abs(first.amount - c.cliffAmount) <= c.cliffAmount * 0.001;
    // a receipt before the computed cliff would mean our timing is wrong
    const result =
      first.time < c.cliffTime ? (tally.early++, "**before our cliff**")
      : close ? (tally.exact++, minutes === 0 ? "exact, same minute" : `exact, ${fmt(minutes)} min after`)
      : first.amount < c.cliffAmount ? (tally.partial++, "partial withdrawal, after the cliff")
      : (tally.more++, "more than the cliff (later unlocks included)");
    row.push(utc(first.time), fmt(first.amount), result, `[${first.sig.slice(0, 8)}…](https://solscan.io/tx/${first.sig})`);
  } else {
    tally.unclaimed++;
    row.push("not claimed yet", "", "unlocked, not yet withdrawn", "");
  }
  console.log(`| ${row.join(" | ")} |`);
}
console.log(
  `\nOf ${picked.length} locks: ${tally.exact} exact (the computed amount, at or after the computed time), ${tally.partial} partial withdrawal${tally.partial === 1 ? "" : "s"} after the cliff, ${tally.more} larger first withdrawal${tally.more === 1 ? "" : "s"}, ${tally.unclaimed} not claimed yet. Receipts before the computed cliff: ${tally.early}.`,
);
