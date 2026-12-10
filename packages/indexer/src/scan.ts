import {
  JUPITER_LOCK_FILTERS,
  JUPITER_LOCK_PROGRAM_ID,
  JUPITER_LOCK_SLICE,
  STREAMFLOW_CLOSED_FILTER,
  STREAMFLOW_OPEN_FILTER,
  STREAMFLOW_PROGRAM_ID,
  STREAMFLOW_SLICE,
  type StreamflowStream,
  type VestingEscrow,
  decodeStreamflow,
  decodeVestingEscrow,
  streamflowEnd,
  streamflowUnlocked,
  vestingTotal,
  vestingUnlocked,
} from "@overhang/core";
import { type RpcOptions, getProgramAccounts } from "./rpc.ts";

export interface ScanResult<T> {
  scanned: number;
  // every decoded account the scan returned
  all: T[];
  live: T[];
  skipped: { reason: string; count: number }[];
}

// Open Streamflow streams that still have something left to release after `now`.
export async function scanStreamflow(url: string, now: bigint, opts?: RpcOptions): Promise<ScanResult<StreamflowStream>> {
  const accounts = await getProgramAccounts(url, STREAMFLOW_PROGRAM_ID, STREAMFLOW_SLICE, [STREAMFLOW_OPEN_FILTER], opts);
  return filterStreamflow(
    accounts.map((a) => decodeStreamflow(a.pubkey, a.data, STREAMFLOW_SLICE.offset)),
    now,
    accounts.length,
  );
}

export function filterStreamflow(streams: StreamflowStream[], now: bigint, scanned = streams.length): ScanResult<StreamflowStream> {
  const live: StreamflowStream[] = [];
  let canceled = 0, empty = 0, done = 0;
  for (const s of streams) {
    if (s.canceledAt !== 0n) canceled++;
    else if (s.depositedAmount === 0n) empty++;
    else if (streamflowEnd(s) <= now && streamflowUnlocked(s, now) >= s.depositedAmount) done++;
    else live.push(s);
  }
  return {
    scanned,
    all: streams,
    live,
    skipped: [
      { reason: "canceled", count: canceled },
      { reason: "empty", count: empty },
      { reason: "fully released", count: done },
    ],
  };
}

// Closed Streamflow streams: finished or cancelled. Only their past cliffs matter (for the study).
export async function scanStreamflowClosed(url: string, opts?: RpcOptions): Promise<StreamflowStream[]> {
  const accounts = await getProgramAccounts(url, STREAMFLOW_PROGRAM_ID, STREAMFLOW_SLICE, [STREAMFLOW_CLOSED_FILTER], opts);
  return accounts.map((a) => decodeStreamflow(a.pubkey, a.data, STREAMFLOW_SLICE.offset));
}

// Uncancelled Jupiter Lock escrows with something left to release after `now`.
export async function scanJupiterLock(url: string, now: bigint, opts?: RpcOptions): Promise<ScanResult<VestingEscrow>> {
  const accounts = await getProgramAccounts(url, JUPITER_LOCK_PROGRAM_ID, JUPITER_LOCK_SLICE, JUPITER_LOCK_FILTERS, opts);
  return filterJupiterLock(
    accounts.map((a) => decodeVestingEscrow(a.pubkey, a.data, JUPITER_LOCK_SLICE.offset)),
    now,
    accounts.length,
  );
}

export function filterJupiterLock(escrows: VestingEscrow[], now: bigint, scanned = escrows.length): ScanResult<VestingEscrow> {
  const live: VestingEscrow[] = [];
  let empty = 0, done = 0, canceled = 0;
  for (const e of escrows) {
    const total = vestingTotal(e);
    if (e.cancelledAt !== 0n) canceled++;
    else if (total === 0n) empty++;
    else if (vestingUnlocked(e, now) >= total) done++;
    else live.push(e);
  }
  return {
    scanned,
    all: escrows,
    live,
    skipped: [
      { reason: "canceled", count: canceled },
      { reason: "empty", count: empty },
      { reason: "fully released", count: done },
    ],
  };
}
