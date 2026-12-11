import type { OtherRecipientIndex, RecipientIndex } from "@overhang/core";

// One shard of the wallet indexes, cut down to the tokens the sample keeps pages
// for. A wallet's other priced tokens move to the other-locks list with the reason,
// so a wallet that has locks never reads as having none.
export function sampleShard(
  recipients: RecipientIndex,
  others: OtherRecipientIndex,
  keep: ReadonlySet<string>,
  symbols: ReadonlyMap<string, string | null>,
): { recipients: RecipientIndex; others: OtherRecipientIndex } {
  const kept: RecipientIndex = {};
  const rest: OtherRecipientIndex = { ...others };
  for (const [wallet, mints] of Object.entries(recipients)) {
    const inSample = mints.filter((m) => keep.has(m));
    if (inSample.length) kept[wallet] = inSample;
    const omitted = mints.filter((m) => !keep.has(m));
    if (omitted.length)
      rest[wallet] = [
        ...(rest[wallet] ?? []),
        ...omitted.map((m) => ({ m, s: symbols.get(m) ?? null, r: "not_in_sample" as const, n: null })),
      ];
  }
  return { recipients: kept, others: rest };
}
