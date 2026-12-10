import { readPubkey, readU64, readU8 } from "./bytes.ts";

export const STREAMFLOW_PROGRAM_ID = "strmRqUCoQUgGUan5YhzUZa6KqdzwX5L6FpUxfmKg5m";

// Offsets of the stream metadata account, from the `streamLayout` struct in
// @streamflow/stream 13.5.0 (dist/esm/solana/index.js). The SDK's own
// STREAM_STRUCT_OFFSET_* constants agree for mint (177) and closed (671).
const OFF = {
  withdrawnAmount: 17,
  canceledAt: 25,
  end: 33,
  sender: 49,
  recipient: 113,
  mint: 177,
  start: 409,
  depositedAmount: 417,
  period: 425,
  amountPerPeriod: 433,
  cliff: 441,
  cliffAmount: 449,
  closed: 671,
  lastRateChangeTime: 688,
  fundsUnlockedAtLastRateChange: 696,
} as const;

// We only fetch bytes 17..704: everything the schedule needs, nothing else.
// Keeps the full program scan around 30 MB instead of over 40.
export const STREAMFLOW_SLICE = { offset: 17, length: 704 - 17 } as const;

// memcmp filter for open streams: `closed` is a single 0 byte, which is "1" in base58.
export const STREAMFLOW_OPEN_FILTER = { memcmp: { offset: OFF.closed, bytes: "1" } } as const;
// and `closed` == 1, which is "2" in base58
export const STREAMFLOW_CLOSED_FILTER = { memcmp: { offset: OFF.closed, bytes: "2" } } as const;

export interface StreamflowStream {
  id: string;
  mint: string;
  sender: string;
  recipient: string;
  withdrawnAmount: bigint;
  canceledAt: bigint;
  start: bigint;
  end: bigint;
  depositedAmount: bigint;
  period: bigint;
  amountPerPeriod: bigint;
  cliff: bigint;
  cliffAmount: bigint;
  closed: boolean;
  lastRateChangeTime: bigint;
  fundsUnlockedAtLastRateChange: bigint;
}

// `data` may be the whole account (sliceOffset 0) or the STREAMFLOW_SLICE bytes.
export function decodeStreamflow(id: string, data: Uint8Array, sliceOffset = 0): StreamflowStream {
  const at = (o: number) => o - sliceOffset;
  return {
    id,
    mint: readPubkey(data, at(OFF.mint)),
    sender: readPubkey(data, at(OFF.sender)),
    recipient: readPubkey(data, at(OFF.recipient)),
    withdrawnAmount: readU64(data, at(OFF.withdrawnAmount)),
    canceledAt: readU64(data, at(OFF.canceledAt)),
    start: readU64(data, at(OFF.start)),
    end: readU64(data, at(OFF.end)),
    depositedAmount: readU64(data, at(OFF.depositedAmount)),
    period: readU64(data, at(OFF.period)),
    amountPerPeriod: readU64(data, at(OFF.amountPerPeriod)),
    cliff: readU64(data, at(OFF.cliff)),
    cliffAmount: readU64(data, at(OFF.cliffAmount)),
    closed: readU8(data, at(OFF.closed)) !== 0,
    lastRateChangeTime: readU64(data, at(OFF.lastRateChangeTime)),
    fundsUnlockedAtLastRateChange: readU64(data, at(OFF.fundsUnlockedAtLastRateChange)),
  };
}

// The SDK's decodeEndTime caps open-ended streams at this value (MAX_SAFE_UNIX_TIME_VALUE).
const MAX_END = 8_640_000_000_000n;

export function streamflowEnd(s: StreamflowStream): bigint {
  return s.end > MAX_END ? MAX_END : s.end;
}

// BigInt division truncates toward zero; the SDK uses Math.floor. They differ
// when a probe time is before a stream's last rate change.
function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return (a % b !== 0n && (a < 0n) !== (b < 0n)) ? q - 1n : q;
}

// Mirrors calculateUnlockedAmount in @streamflow/stream 13.5.0 so our numbers
// are the ones Streamflow's own app shows.
export function streamflowUnlocked(s: StreamflowStream, t: bigint): bigint {
  const deposited = s.depositedAmount;
  if (t < s.cliff) return 0n;
  if (t > streamflowEnd(s)) return deposited;
  // a zero period would divide by zero; the program rejects it, but be safe with old accounts
  if (s.period === 0n) return deposited;
  const rateChanged = s.lastRateChangeTime !== 0n;
  const savedFunds = rateChanged ? s.fundsUnlockedAtLastRateChange : s.cliffAmount;
  const savedTime = rateChanged ? s.lastRateChangeTime : s.cliff;
  const streamed = floorDiv(t - savedTime, s.period) * s.amountPerPeriod + savedFunds;
  return streamed < deposited ? streamed : deposited;
}
