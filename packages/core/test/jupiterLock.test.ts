import { readFileSync } from "node:fs";
import { BorshAccountsCoder, type Idl } from "@coral-xyz/anchor";
import { describe, expect, it } from "vitest";
import {
  JUPITER_LOCK_PROGRAM_ID,
  JUPITER_LOCK_SLICE,
  VESTING_ESCROW_DISCRIMINATOR,
  VESTING_ESCROW_DISCRIMINATOR_B58,
  type VestingEscrow,
  decodeVestingEscrow,
  vestingEnd,
  vestingTotal,
  vestingUnlocked,
} from "../src/jupiterLock.ts";
import { bytesToBase58 } from "../src/bytes.ts";

const fixtures = JSON.parse(
  readFileSync(new URL("./fixtures/jupiter-lock-accounts.json", import.meta.url), "utf8"),
) as { recordedAtUnix: number; accounts: { id: string; data: string }[] };

// The VestingEscrow account written out as an Anchor IDL, so Anchor's own Borsh
// coder decodes the same bytes independently of our hand-written offsets.
const idl = {
  address: JUPITER_LOCK_PROGRAM_ID,
  metadata: { name: "locker", version: "0.4.0", spec: "0.1.0" },
  instructions: [],
  accounts: [{ name: "VestingEscrow", discriminator: [...VESTING_ESCROW_DISCRIMINATOR] }],
  types: [
    {
      name: "VestingEscrow",
      type: {
        kind: "struct",
        fields: [
          { name: "recipient", type: "pubkey" },
          { name: "token_mint", type: "pubkey" },
          { name: "creator", type: "pubkey" },
          { name: "base", type: "pubkey" },
          { name: "escrow_bump", type: "u8" },
          { name: "update_recipient_mode", type: "u8" },
          { name: "cancel_mode", type: "u8" },
          { name: "token_program_flag", type: "u8" },
          { name: "padding_0", type: { array: ["u8", 4] } },
          { name: "cliff_time", type: "u64" },
          { name: "frequency", type: "u64" },
          { name: "cliff_unlock_amount", type: "u64" },
          { name: "amount_per_period", type: "u64" },
          { name: "number_of_period", type: "u64" },
          { name: "total_claimed_amount", type: "u64" },
          { name: "vesting_start_time", type: "u64" },
          { name: "cancelled_at", type: "u64" },
          { name: "padding_1", type: "u64" },
          { name: "buffer", type: { array: ["u128", 5] } },
        ],
      },
    },
  ],
} as unknown as Idl;
const coder = new BorshAccountsCoder(idl);

function escrow(over: Partial<VestingEscrow>): VestingEscrow {
  return {
    id: "x", mint: "m", recipient: "r", creator: "c", cancelMode: 0,
    cliffTime: 1_000n, frequency: 100n, cliffUnlockAmount: 50n, amountPerPeriod: 10n,
    numberOfPeriod: 5n, totalClaimedAmount: 0n, vestingStartTime: 900n, cancelledAt: 0n,
    ...over,
  };
}

describe("decodeVestingEscrow against Anchor's Borsh coder", () => {
  it("has fixtures covering future cliffs, partial claims and cancelled escrows", () => {
    const now = BigInt(fixtures.recordedAtUnix);
    const decoded = fixtures.accounts.map((a) => decodeVestingEscrow(a.id, Buffer.from(a.data, "base64")));
    expect(decoded.length).toBeGreaterThanOrEqual(40);
    expect(decoded.filter((e) => e.cliffTime > now).length).toBeGreaterThanOrEqual(8);
    expect(decoded.filter((e) => e.totalClaimedAmount > 0n && e.totalClaimedAmount < vestingTotal(e)).length).toBeGreaterThanOrEqual(8);
    expect(decoded.filter((e) => e.cancelledAt !== 0n).length).toBeGreaterThanOrEqual(4);
  });

  for (const { id, data } of fixtures.accounts) {
    it(`matches Anchor on ${id}`, () => {
      const bytes = Buffer.from(data, "base64");
      const ours = decodeVestingEscrow(id, bytes);
      const a = coder.decode("VestingEscrow", bytes);
      expect(ours.recipient).toBe(a.recipient.toBase58());
      expect(ours.mint).toBe(a.token_mint.toBase58());
      expect(ours.creator).toBe(a.creator.toBase58());
      expect(ours.cancelMode).toBe(a.cancel_mode);
      for (const [mine, theirs] of [
        [ours.cliffTime, a.cliff_time],
        [ours.frequency, a.frequency],
        [ours.cliffUnlockAmount, a.cliff_unlock_amount],
        [ours.amountPerPeriod, a.amount_per_period],
        [ours.numberOfPeriod, a.number_of_period],
        [ours.totalClaimedAmount, a.total_claimed_amount],
        [ours.vestingStartTime, a.vesting_start_time],
        [ours.cancelledAt, a.cancelled_at],
      ] as const) {
        expect(mine.toString()).toBe(theirs.toString());
      }
    });
  }

  it("never shows more claimed than unlocked at the time the fixtures were recorded", () => {
    const now = BigInt(fixtures.recordedAtUnix);
    for (const { id, data } of fixtures.accounts) {
      const e = decodeVestingEscrow(id, Buffer.from(data, "base64"));
      if (e.cancelledAt !== 0n) continue;
      expect(e.totalClaimedAmount <= vestingUnlocked(e, now), id).toBe(true);
    }
  });

  it("decodes the fetched slice the same as the whole account", () => {
    for (const { id, data } of fixtures.accounts) {
      const bytes = Buffer.from(data, "base64");
      const slice = bytes.subarray(JUPITER_LOCK_SLICE.offset, JUPITER_LOCK_SLICE.offset + JUPITER_LOCK_SLICE.length);
      expect(decodeVestingEscrow(id, slice, JUPITER_LOCK_SLICE.offset)).toEqual(decodeVestingEscrow(id, bytes));
    }
  });

  it("uses a base58 filter string that is exactly the discriminator bytes", () => {
    expect(bytesToBase58(VESTING_ESCROW_DISCRIMINATOR)).toBe(VESTING_ESCROW_DISCRIMINATOR_B58);
  });

  it("rejects an account with a different discriminator", () => {
    const bytes = Buffer.from(fixtures.accounts[0]!.data, "base64");
    bytes[0] = bytes[0]! ^ 0xff;
    expect(() => decodeVestingEscrow("bad", bytes)).toThrow(/not a VestingEscrow/);
  });
});

describe("vestingUnlocked", () => {
  const e = escrow({});

  it("releases nothing before the cliff", () => {
    expect(vestingUnlocked(e, 999n)).toBe(0n);
  });

  it("releases the cliff amount at the cliff and one period per full frequency after", () => {
    expect(vestingUnlocked(e, 1_000n)).toBe(50n);
    expect(vestingUnlocked(e, 1_099n)).toBe(50n);
    expect(vestingUnlocked(e, 1_100n)).toBe(60n);
    expect(vestingUnlocked(e, 1_250n)).toBe(70n);
  });

  it("stops at number_of_period and equals the total from the end on", () => {
    expect(vestingEnd(e)).toBe(1_500n);
    expect(vestingUnlocked(e, vestingEnd(e))).toBe(vestingTotal(e));
    expect(vestingUnlocked(e, 10_000_000n)).toBe(100n);
  });

  it("treats a zero frequency as fully unlocked at the cliff", () => {
    const lump = escrow({ frequency: 0n });
    expect(vestingUnlocked(lump, 999n)).toBe(0n);
    expect(vestingUnlocked(lump, 1_000n)).toBe(vestingTotal(lump));
  });
});
