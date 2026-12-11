// Copies a real snapshot's reliable tokens into data/sample so the site runs
// from a fresh clone without an API key. Every number in the sample is real and
// dated by its summary.json; nothing is generated here.
// Usage: pnpm --filter @overhang/indexer sample [snapshotDir] [sampleDir]
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { RecipientIndex, SearchEntry, TokenRow } from "@overhang/core";

const [from = "../../.data/snapshot", to = "../../data/sample"] = process.argv.slice(2);
const src = resolve(from);
const dst = resolve(to);

const tokens = JSON.parse(await readFile(join(src, "tokens.json"), "utf8")) as TokenRow[];
const keep = new Set(tokens.map((t) => t.mint));

await rm(dst, { recursive: true, force: true });
await mkdir(join(dst, "token"), { recursive: true });
await mkdir(join(dst, "recipients"), { recursive: true });

for (const f of ["summary.json", "tokens.json", "study.json"]) await cp(join(src, f), join(dst, f));
// search only what the sample can open, so no result leads to a missing page
const search = JSON.parse(await readFile(join(src, "search.json"), "utf8")) as SearchEntry[];
await writeFile(join(dst, "search.json"), JSON.stringify(search.filter((e) => keep.has(e.m))));
for (const mint of keep) await cp(join(src, "token", `${mint}.json`), join(dst, "token", `${mint}.json`));

let wallets = 0;
for (const f of await readdir(join(src, "recipients"))) {
  const shard = JSON.parse(await readFile(join(src, "recipients", f), "utf8")) as RecipientIndex;
  const out: RecipientIndex = {};
  for (const [wallet, mints] of Object.entries(shard)) {
    const kept = mints.filter((m) => keep.has(m));
    if (kept.length) out[wallet] = kept;
  }
  if (Object.keys(out).length) {
    wallets += Object.keys(out).length;
    await writeFile(join(dst, "recipients", f), JSON.stringify(out));
  }
}
// locks in tokens without a page never point at a detail file, so the index is copied whole
await cp(join(src, "others"), join(dst, "others"), { recursive: true });
console.log(`sample: ${keep.size} tokens, ${wallets} recipient wallets, plus the other-locks index -> ${dst}`);
