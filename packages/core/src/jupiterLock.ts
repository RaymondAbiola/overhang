import { readPubkey, readU64, readU8 } from "./bytes.ts";

export const JUPITER_LOCK_PROGRAM_ID = "LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn";

// Anchor discriminator of the VestingEscrow account (locker program 0.4.0).
export const VESTING_ESCROW_DISCRIMINATOR = Uint8Array.from([244, 119, 183, 4, 73, 116, 135, 195]);
// Same bytes in base58, for a getProgramAccounts memcmp filter.
export const VESTING_ESCROW_DISCRIMINATOR_B58 = "hteFiUjrzUz";

// Offsets include the 8-byte discriminator. Field order is the VestingEscrow
// account of Jupiter's locker program: recipient, token_mint, creator, base,
// four u8 flags, 4 bytes padding, then the u64 schedule fields.
const OFF = {
  recipient: 8,
  mint: 40,
  creator: 72,
  cancelMode: 138,
  cliffTime: 144,
  frequency: 152,
  cliffUnlockAmount: 160,
  amountPerPeriod: 168,
  numberOfPeriod: 176,
  totalClaimedAmount: 184,
  vestingStartTime: 192,
  cancelledAt: 200,
} as const;

// Bytes 8..208: recipient through cancelled_at.
export const JUPITER_LOCK_SLICE = { offset: 8, length: 208 - 8 } as const;

// Cancelled escrows are fetched too: a cliff released before the cancellation still
// happened, so the study needs it. The calendar drops cancelled escrows in code.
export const JUPITER_LOCK_FILTERS = [{ memcmp: { offset: 0, bytes: VESTING_ESCROW_DISCRIMINATOR_B58 } }] as const;

export interface VestingEscrow {
  id: string;
  mint: string;
  recipient: string;
  creator: string;
  cancelMode: number;
  cliffTime: bigint;
  frequency: bigint;
  cliffUnlockAmount: bigint;
  amountPerPeriod: bigint;
  numberOfPeriod: bigint;
  totalClaimedAmount: bigint;
  vestingStartTime: bigint;
  cancelledAt: bigint;
}

export function decodeVestingEscrow(id: string, data: Uint8Array, sliceOffset = 0): VestingEscrow {
  if (sliceOffset === 0) {
    const disc = data.subarray(0, 8);
    if (disc.length !== 8 || disc.some((b, i) => b !== VESTING_ESCROW_DISCRIMINATOR[i])) {
      throw new Error(`${id} is not a VestingEscrow account`);
    }
  }
  const at = (o: number) => o - sliceOffset;
  return {
    id,
    recipient: readPubkey(data, at(OFF.recipient)),
    mint: readPubkey(data, at(OFF.mint)),
    creator: readPubkey(data, at(OFF.creator)),
    cancelMode: readU8(data, at(OFF.cancelMode)),
    cliffTime: readU64(data, at(OFF.cliffTime)),
    frequency: readU64(data, at(OFF.frequency)),
    cliffUnlockAmount: readU64(data, at(OFF.cliffUnlockAmount)),
    amountPerPeriod: readU64(data, at(OFF.amountPerPeriod)),
    numberOfPeriod: readU64(data, at(OFF.numberOfPeriod)),
    totalClaimedAmount: readU64(data, at(OFF.totalClaimedAmount)),
    vestingStartTime: readU64(data, at(OFF.vestingStartTime)),
    cancelledAt: readU64(data, at(OFF.cancelledAt)),
  };
}

export function vestingTotal(e: VestingEscrow): bigint {
  return e.cliffUnlockAmount + e.amountPerPeriod * e.numberOfPeriod;
}

export function vestingEnd(e: VestingEscrow): bigint {
  return e.cliffTime + e.numberOfPeriod * e.frequency;
}

// Same rule as getAccumulatedAmount in jup-ag/jup-lock-starter (src/lock/parse.ts):
// nothing before cliff_time, then the cliff amount plus one amount_per_period
// per full frequency elapsed, capped at number_of_period.
export function vestingUnlocked(e: VestingEscrow, t: bigint): bigint {
  if (t < e.cliffTime) return 0n;
  if (e.frequency === 0n) return vestingTotal(e);
  const periods = (t - e.cliffTime) / e.frequency;
  const vested = periods < e.numberOfPeriod ? periods : e.numberOfPeriod;
  return e.cliffUnlockAmount + vested * e.amountPerPeriod;
}
