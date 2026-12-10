import { vestingEnd, vestingTotal, vestingUnlocked, type VestingEscrow } from "./jupiterLock.ts";
import { streamflowEnd, streamflowUnlocked, type StreamflowStream } from "./streamflow.ts";
import { SECONDS_PER_DAY } from "./time.ts";

export type LockSource = "streamflow" | "jupiter_lock";

// One shape for both programs, so everything downstream ignores where a lock lives.
export interface Lock {
  source: LockSource;
  id: string;
  mint: string;
  recipient: string;
  // Streamflow sender or Jupiter Lock creator: whoever funded the lock
  funder: string;
  total: bigint;
  cliffTime: bigint;
  cliffAmount: bigint;
  end: bigint;
  unlocked(t: bigint): bigint;
}

export function lockFromStreamflow(s: StreamflowStream): Lock {
  return {
    source: "streamflow",
    id: s.id,
    mint: s.mint,
    recipient: s.recipient,
    funder: s.sender,
    total: s.depositedAmount,
    cliffTime: s.cliff,
    cliffAmount: s.cliffAmount,
    end: streamflowEnd(s),
    unlocked: (t) => streamflowUnlocked(s, t),
  };
}

export function lockFromVestingEscrow(e: VestingEscrow): Lock {
  return {
    source: "jupiter_lock",
    id: e.id,
    mint: e.mint,
    recipient: e.recipient,
    funder: e.creator,
    total: vestingTotal(e),
    cliffTime: e.cliffTime,
    cliffAmount: e.cliffUnlockAmount,
    end: vestingEnd(e),
    unlocked: (t) => vestingUnlocked(e, t),
  };
}

export interface DayRelease {
  // UTC day number (unix seconds / 86400)
  day: number;
  // released in one step by a cliff that falls on this day
  cliff: bigint;
  // everything else released that day (periodic and linear vesting)
  linear: bigint;
  // locks releasing anything this day
  locks: number;
}

export interface TokenSchedule {
  mint: string;
  locks: number;
  recipients: number;
  sources: LockSource[];
  stillLocked: bigint;
  // released in the windows (now, now + N days]
  next7d: bigint;
  next30d: bigint;
  next90d: bigint;
  // releases per UTC day from today through `horizonDays`, empty days omitted
  days: DayRelease[];
}

const D = BigInt(SECONDS_PER_DAY);

// Convention: an amount counts on the UTC day containing the second it unlocks.
// Released on day k = unlocked(last second of day k) - unlocked(last second of day k-1),
// and today starts from `now`. So the day totals sum exactly to
// unlocked(last second of the final day) - unlocked(now).
export function buildSchedules(locks: Lock[], now: bigint, horizonDays = 90): TokenSchedule[] {
  const byMint = new Map<string, Lock[]>();
  for (const l of locks) {
    const list = byMint.get(l.mint);
    if (list) list.push(l);
    else byMint.set(l.mint, [l]);
  }

  const today = now / D;
  const lastDay = today + BigInt(horizonDays);
  const out: TokenSchedule[] = [];

  for (const [mint, list] of byMint) {
    const days = new Map<number, DayRelease>();
    let stillLocked = 0n;
    let next7d = 0n, next30d = 0n, next90d = 0n;

    for (const l of list) {
      const atNow = l.unlocked(now);
      stillLocked += l.total - atNow;
      if (atNow >= l.total) continue;
      next7d += l.unlocked(now + 7n * D) - atNow;
      next30d += l.unlocked(now + 30n * D) - atNow;
      next90d += l.unlocked(now + 90n * D) - atNow;

      // nothing can release before the cliff's day or after the end's day
      const first = l.cliffTime / D > today ? l.cliffTime / D : today;
      const last = l.end / D < lastDay ? l.end / D : lastDay;
      let prev = first === today ? atNow : l.unlocked(first * D - 1n);
      for (let d = first; d <= last; d++) {
        const cur = l.unlocked((d + 1n) * D - 1n);
        const released = cur - prev;
        prev = cur;
        if (released <= 0n) continue;
        const cliffToday = l.cliffAmount > 0n && l.cliffTime / D === d && l.cliffTime > now;
        const cliffPart = cliffToday ? (l.cliffAmount < released ? l.cliffAmount : released) : 0n;
        const key = Number(d);
        const entry = days.get(key) ?? { day: key, cliff: 0n, linear: 0n, locks: 0 };
        entry.cliff += cliffPart;
        entry.linear += released - cliffPart;
        entry.locks += 1;
        days.set(key, entry);
        if (cur >= l.total) break;
      }
    }

    out.push({
      mint,
      locks: list.length,
      recipients: new Set(list.map((l) => l.recipient)).size,
      sources: [...new Set(list.map((l) => l.source))].sort(),
      stillLocked,
      next7d,
      next30d,
      next90d,
      days: [...days.values()].sort((a, b) => a.day - b.day),
    });
  }
  return out;
}
