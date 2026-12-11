import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeVestingEscrow, type VestingEscrow } from "../src/jupiterLock.ts";
import { buildSchedules, lockFromStreamflow, lockFromVestingEscrow, type Lock } from "../src/schedule.ts";
import { decodeStreamflow, type StreamflowStream } from "../src/streamflow.ts";

const D = 86_400n;
const load = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8")) as {
    recordedAtUnix?: number;
    accounts: { id: string; data: string }[];
  };

function escrow(over: Partial<VestingEscrow>): VestingEscrow {
  return {
    id: "e", mint: "MINT", recipient: "R", creator: "C", cancelMode: 0,
    cliffTime: 0n, frequency: 0n, cliffUnlockAmount: 0n, amountPerPeriod: 0n,
    numberOfPeriod: 0n, totalClaimedAmount: 0n, vestingStartTime: 0n, cancelledAt: 0n,
    ...over,
  };
}

const now = 100n * D + 3_600n; // 01:00 UTC on day 100

describe("buildSchedules", () => {
  it("puts a cliff at exactly midnight on the new day, not the day before", () => {
    const l = lockFromVestingEscrow(escrow({ cliffTime: 103n * D, cliffUnlockAmount: 500n }));
    const [s] = buildSchedules([l], now);
    expect(s!.days).toEqual([{ day: 103, cliff: 500n, linear: 0n, locks: 1 }]);
  });

  it("splits a cliff from the periodic release that follows it", () => {
    const l = lockFromVestingEscrow(
      escrow({ cliffTime: 102n * D + 10n, cliffUnlockAmount: 1_000n, frequency: D, amountPerPeriod: 10n, numberOfPeriod: 3n }),
    );
    const [s] = buildSchedules([l], now);
    expect(s!.days).toEqual([
      { day: 102, cliff: 1_000n, linear: 0n, locks: 1 },
      { day: 103, cliff: 0n, linear: 10n, locks: 1 },
      { day: 104, cliff: 0n, linear: 10n, locks: 1 },
      { day: 105, cliff: 0n, linear: 10n, locks: 1 },
    ]);
    expect(s!.next7d).toBe(1_030n);
    expect(s!.stillLocked).toBe(1_030n);
  });

  it("does not call an already passed cliff a cliff", () => {
    const l = lockFromVestingEscrow(
      escrow({ cliffTime: 90n * D, cliffUnlockAmount: 1_000n, frequency: D, amountPerPeriod: 5n, numberOfPeriod: 20n }),
    );
    const [s] = buildSchedules([l], now);
    expect(s!.days.every((d) => d.cliff === 0n)).toBe(true);
    expect(s!.stillLocked).toBe(5n * 10n);
  });

  it("groups locks by mint and counts distinct recipients", () => {
    const a = lockFromVestingEscrow(escrow({ id: "a", recipient: "R1", cliffTime: 101n * D, cliffUnlockAmount: 1n }));
    const b = lockFromVestingEscrow(escrow({ id: "b", recipient: "R1", cliffTime: 102n * D, cliffUnlockAmount: 1n }));
    const c = lockFromVestingEscrow(escrow({ id: "c", recipient: "R2", mint: "OTHER", cliffTime: 101n * D, cliffUnlockAmount: 1n }));
    const out = buildSchedules([a, b, c], now);
    const mint = out.find((s) => s.mint === "MINT")!;
    expect(mint.locks).toBe(2);
    expect(mint.recipients).toBe(1);
    expect(out.find((s) => s.mint === "OTHER")!.locks).toBe(1);
  });

  it("adds up exactly to the official unlock formulas on every recorded mainnet lock", () => {
    const jl = load("jupiter-lock-accounts.json");
    const sf = load("streamflow-accounts.json");
    const at = BigInt(jl.recordedAtUnix!);
    const locks: Lock[] = [
      ...jl.accounts.map((a) => decodeVestingEscrow(a.id, Buffer.from(a.data, "base64"))).filter((e) => e.cancelledAt === 0n).map(lockFromVestingEscrow),
      ...sf.accounts.map((a) => decodeStreamflow(a.id, Buffer.from(a.data, "base64"))).filter((s) => s.canceledAt === 0n).map(lockFromStreamflow),
    ];
    const horizon = 400;
    const lastSecond = (at / D + BigInt(horizon) + 1n) * D - 1n;
    for (const s of buildSchedules(locks, at, horizon)) {
      const mine = locks.filter((l) => l.mint === s.mint);
      const expected = mine.reduce((n, l) => n + (l.unlocked(lastSecond) - l.unlocked(at)), 0n);
      const got = s.days.reduce((n, d) => n + d.cliff + d.linear, 0n);
      expect(got, s.mint).toBe(expected);
      expect(s.next30d, s.mint).toBe(mine.reduce((n, l) => n + l.unlocked(at + 30n * D) - l.unlocked(at), 0n));
    }
  });

  it("gives the exact second of the next release on every recorded mainnet lock", () => {
    const jl = load("jupiter-lock-accounts.json");
    const sf = load("streamflow-accounts.json");
    const streams = sf.accounts.map((a) => decodeStreamflow(a.id, Buffer.from(a.data, "base64")));
    // Streamflow's formula only describes a rate-changed stream from the change on
    const validFrom = new Map(streams.map((s) => [s.id, s.lastRateChangeTime]));
    const locks: Lock[] = [
      ...jl.accounts.map((a) => decodeVestingEscrow(a.id, Buffer.from(a.data, "base64"))).map(lockFromVestingEscrow),
      ...streams.map(lockFromStreamflow),
    ];
    let checked = 0;
    for (const l of locks) {
      const from = validFrom.get(l.id) ?? 0n;
      const probes = [0n, l.cliffTime - 1n, l.cliffTime, l.cliffTime + 1n, (l.cliffTime + l.end) / 2n, l.end - 1n, l.end, from, from + 1n, BigInt(jl.recordedAtUnix!)];
      for (const t of probes.filter((x) => x >= 0n && x >= from)) {
        const next = l.nextReleaseAfter(t);
        if (l.unlocked(t) >= l.total) {
          expect(next, `${l.id} t=${t}`).toBeNull();
          continue;
        }
        expect(next, `${l.id} t=${t}`).not.toBeNull();
        expect(next! > t, `${l.id} t=${t}`).toBe(true);
        expect(l.unlocked(next!) > l.unlocked(t), `${l.id} more at next, t=${t}`).toBe(true);
        expect(l.unlocked(next! - 1n), `${l.id} nothing earlier, t=${t}`).toBe(l.unlocked(t));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it("counts a Streamflow remainder that unlocks one second after the end, on the next day", () => {
    // ends at the last second of day 102; the period does not divide the span, so 200
    // tokens are released at end + 1, which is the first second of day 103
    const s: StreamflowStream = {
      id: "s", mint: "M", sender: "a", recipient: "b", withdrawnAmount: 0n, canceledAt: 0n,
      start: 100n * D, end: 102n * D + 86_399n, depositedAmount: 1_000n, period: 100_000n, amountPerPeriod: 400n,
      cliff: 100n * D, cliffAmount: 0n, closed: false, lastRateChangeTime: 0n, fundsUnlockedAtLastRateChange: 0n,
    };
    const [x] = buildSchedules([lockFromStreamflow(s)], 99n * D, 30);
    const daily = x!.days.reduce((n, d) => n + d.cliff + d.linear, 0n);
    expect(x!.next7d).toBe(1_000n);
    expect(daily).toBe(1_000n);
    expect(x!.days.at(-1)).toEqual({ day: 103, cliff: 0n, linear: 200n, locks: 1 });
  });
});
