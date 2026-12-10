import { readFileSync } from "node:fs";
import {
  decodeStreamflow,
  decodeVestingEscrow,
  streamflowUnlocked,
  vestingTotal,
  vestingUnlocked,
} from "@overhang/core";
import { describe, expect, it } from "vitest";
import { filterJupiterLock, filterStreamflow } from "../src/scan.ts";

const load = (name: string) =>
  JSON.parse(readFileSync(new URL(`../../core/test/fixtures/${name}`, import.meta.url), "utf8")) as {
    recordedAtUnix?: number;
    accounts: { id: string; data: string }[];
  };

const sf = load("streamflow-accounts.json").accounts.map((a) => decodeStreamflow(a.id, Buffer.from(a.data, "base64")));
const jlFile = load("jupiter-lock-accounts.json");
const jl = jlFile.accounts.map((a) => decodeVestingEscrow(a.id, Buffer.from(a.data, "base64")));
const now = BigInt(jlFile.recordedAtUnix!);

describe("filterStreamflow", () => {
  it("keeps exactly the streams with something left to release", () => {
    const { live, skipped } = filterStreamflow(sf, now);
    for (const s of live) expect(streamflowUnlocked(s, now) < s.depositedAmount, s.id).toBe(true);
    const total = live.length + skipped.reduce((n, x) => n + x.count, 0);
    expect(total).toBe(sf.length);
    expect(live.length).toBeGreaterThan(0);
  });
});

describe("filterJupiterLock", () => {
  it("drops cancelled and fully vested escrows and keeps the rest", () => {
    const { live, skipped } = filterJupiterLock(jl, now);
    for (const e of live) {
      expect(e.cancelledAt, e.id).toBe(0n);
      expect(vestingUnlocked(e, now) < vestingTotal(e), e.id).toBe(true);
    }
    expect(skipped.find((s) => s.reason === "canceled")!.count).toBeGreaterThanOrEqual(4);
    expect(live.length + skipped.reduce((n, x) => n + x.count, 0)).toBe(jl.length);
  });
});
