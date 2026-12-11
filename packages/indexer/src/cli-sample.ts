// Copies a real snapshot's reliable tokens into data/sample so the site runs
// from a fresh clone without an API key. Every number in the sample is real and
// dated by its summary.json; nothing is generated here.
// Usage: pnpm --filter @overhang/indexer sample [snapshotDir] [sampleDir]
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { OtherRecipientIndex, RecipientIndex, SearchEntry, SnapshotSummary, TokenRow } from "@overhang/core";
import { sampleShard } from "./sample.ts";

const [from = "../../.data/snapshot", to = "../../data/sample"] = process.argv.slice(2);
const top = resolve(from);
const dst = resolve(to);
const readJson = async <T>(path: string) => JSON.parse(await readFile(path, "utf8")) as T;

const summary = await readJson<SnapshotSummary>(join(top, "summary.json"));
const id = String(summary.asOfUnix);
const src = join(top, id);
const out = join(dst, id);

const tokens = await readJson<TokenRow[]>(join(src, "tokens.json"));
const keep = new Set(tokens.map((t) => t.mint));

await rm(dst, { recursive: true, force: true });
for (const sub of ["token", "recipients", "others"]) await mkdir(join(out, sub), { recursive: true });

await cp(join(top, "summary.json"), join(dst, "summary.json"));
for (const f of ["tokens.json", "study.json"]) await cp(join(src, f), join(out, f));
const search = await readJson<SearchEntry[]>(join(src, "search.json"));
// search only what the sample can open, so no result leads to a missing page
await writeFile(join(out, "search.json"), JSON.stringify(search.filter((e) => keep.has(e.m))));
const symbols = new Map(search.map((e) => [e.m, e.s]));
for (const mint of keep) await cp(join(src, "token", `${mint}.json`), join(out, "token", `${mint}.json`));

const listed = async (dir: string) => (await readdir(join(src, dir))).filter((f) => f.endsWith(".json"));
const shards = new Set([...(await listed("recipients")), ...(await listed("others"))]);
// a shard can exist in one index and not the other; a file that is there must parse
const orEmpty = <T>(path: string, empty: T) => (existsSync(path) ? readJson<T>(path) : Promise.resolve(empty));
let wallets = 0;
let moved = 0;
for (const f of shards) {
  const recipients = await orEmpty<RecipientIndex>(join(src, "recipients", f), {});
  const others = await orEmpty<OtherRecipientIndex>(join(src, "others", f), {});
  const cut = sampleShard(recipients, others, keep, symbols);
  wallets += Object.keys(cut.recipients).length;
  moved += Object.values(cut.others).flat().filter((o) => o.r === "not_in_sample").length;
  if (Object.keys(cut.recipients).length) await writeFile(join(out, "recipients", f), JSON.stringify(cut.recipients));
  if (Object.keys(cut.others).length) await writeFile(join(out, "others", f), JSON.stringify(cut.others));
}
console.log(`sample ${id}: ${keep.size} tokens, ${wallets} wallets with sample pages, ${moved} locks listed as not in the sample -> ${dst}`);
