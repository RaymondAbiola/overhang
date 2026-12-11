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
  // first second after t at which more becomes unlocked, or null if nothing is left.
  // For a Streamflow stream whose rate was changed, only defined for t at or after
  // the change: Streamflow's own formula does not describe the time before it.
  // Overhang only asks about times after now, which is always after any change.
  nextReleaseAfter(t: bigint): bigint | null;
}

function floorDivBig(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== 0n && (a < 0n) !== (b < 0n) ? q - 1n : q;
}

// Releases happen at the cliff and then on a grid of `period` seconds through
// `anchor` (which can lie after the cliff, for a Streamflow rate change), up to
// `end`. A grid point can release nothing (a zero cliff amount, say), so keep
// stepping until the unlocked amount actually grows.
function firstGrowth(
  t: bigint, unlocked: (x: bigint) => bigint, cliff: bigint, anchor: bigint, period: bigint, end: bigint,
): bigint | null {
  const base = unlocked(t);
  if (t < cliff && unlocked(cliff) > base) return cliff;
  if (period <= 0n) return null;
  const from = t < cliff ? cliff : t;
  let at = anchor + (floorDivBig(from - anchor, period) + 1n) * period;
  for (let i = 0; at <= end && i < 4; i++, at += period) {
    if (unlocked(at) > base) return at;
  }
  return null;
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
    nextReleaseAfter(t) {
      if (streamflowUnlocked(s, t) >= s.depositedAmount) return null;
      const anchor = s.lastRateChangeTime !== 0n ? s.lastRateChangeTime : s.cliff;
      const end = streamflowEnd(s);
      // past the last period that adds anything, whatever remains comes out just after the end
      return firstGrowth(t, (x) => streamflowUnlocked(s, x), s.cliff, anchor, s.period, end) ?? end + 1n;
    },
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
    nextReleaseAfter(t) {
      if (vestingUnlocked(e, t) >= vestingTotal(e)) return null;
      return firstGrowth(t, (x) => vestingUnlocked(e, x), e.cliffTime, e.cliffTime, e.frequency, vestingEnd(e));
    },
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
      // Streamflow releases any remainder one second after `end`, which can be the next day
      const finalDay = (l.end + 1n) / D;
      const last = finalDay < lastDay ? finalDay : lastDay;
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
