import { readFileSync } from "node:fs";
import { Contract, STREAM_STRUCT_OFFSETS, decodeStream } from "@streamflow/stream";
import { describe, expect, it } from "vitest";
import { STREAMFLOW_SLICE, decodeStreamflow, streamflowUnlocked } from "../src/streamflow.ts";

const fixtures = JSON.parse(
  readFileSync(new URL("./fixtures/streamflow-accounts.json", import.meta.url), "utf8"),
) as { accounts: { id: string; data: string }[] };

// Times that exercise every branch: before the cliff, the cliff itself, period
// boundaries, the last rate change, the end, and well past it.
function probes(s: ReturnType<typeof decodeStreamflow>): number[] {
  const cliff = Number(s.cliff);
  const end = Math.min(Number(s.end), 8.64e12);
  const period = Math.max(Number(s.period), 1);
  const lrc = Number(s.lastRateChangeTime);
  const ts = [
    0, cliff - 1, cliff, cliff + 1, cliff + period - 1, cliff + period, cliff + 3 * period + 7,
    Math.floor((cliff + end) / 2), end - 1, end, end + 1, 1_797_000_000, 1_800_000_000,
  ];
  if (lrc) ts.push(lrc - 1, lrc, lrc + period, lrc + 5 * period + 3);
  return ts.filter((t) => t >= 0 && Number.isSafeInteger(t));
}

describe("decodeStreamflow against @streamflow/stream 13.5.0", () => {
  it("uses the same field offsets the SDK exports", () => {
    expect(STREAM_STRUCT_OFFSETS).toEqual({ mint: 177, recipient: 113, sender: 49, closed: 671 });
  });

  it("has fixtures covering open, rate-changed and closed streams", () => {
    const decoded = fixtures.accounts.map((a) => decodeStreamflow(a.id, Buffer.from(a.data, "base64")));
    expect(decoded.length).toBeGreaterThanOrEqual(40);
    expect(decoded.filter((s) => s.lastRateChangeTime !== 0n).length).toBeGreaterThanOrEqual(8);
    expect(decoded.filter((s) => s.closed).length).toBeGreaterThanOrEqual(4);
  });

  for (const { id, data } of fixtures.accounts) {
    it(`matches the SDK on ${id}`, () => {
      const bytes = Buffer.from(data, "base64");
      const ours = decodeStreamflow(id, bytes);
      const sdk = decodeStream(bytes);

      expect(ours.mint).toBe(sdk.mint.toBase58());
      expect(ours.sender).toBe(sdk.sender.toBase58());
      expect(ours.recipient).toBe(sdk.recipient.toBase58());
      expect(ours.depositedAmount.toString()).toBe(sdk.depositedAmount.toString());
      expect(ours.withdrawnAmount.toString()).toBe(sdk.withdrawnAmount.toString());
      expect(ours.cliff.toString()).toBe(sdk.cliff.toString());
      expect(ours.cliffAmount.toString()).toBe(sdk.cliffAmount.toString());
      expect(ours.period.toString()).toBe(sdk.period.toString());
      expect(ours.amountPerPeriod.toString()).toBe(sdk.amountPerPeriod.toString());
      expect(ours.end.toString()).toBe(sdk.end.toString());
      expect(ours.closed).toBe(sdk.closed);
      expect(ours.lastRateChangeTime.toString()).toBe(sdk.lastRateChangeTime.toString());

      const contract = new Contract(sdk);
      for (const t of probes(ours)) {
        expect(streamflowUnlocked(ours, BigInt(t)).toString(), `t=${t}`).toBe(contract.unlocked(t).toString());
      }
    });
  }

  it("decodes the fetched slice the same as the whole account", () => {
    for (const { id, data } of fixtures.accounts) {
      const bytes = Buffer.from(data, "base64");
      const slice = bytes.subarray(STREAMFLOW_SLICE.offset, STREAMFLOW_SLICE.offset + STREAMFLOW_SLICE.length);
      expect(decodeStreamflow(id, slice, STREAMFLOW_SLICE.offset)).toEqual(decodeStreamflow(id, bytes));
    }
  });

  it("refuses a slice that is too short instead of reading garbage", () => {
    expect(() => decodeStreamflow("x", new Uint8Array(100), STREAMFLOW_SLICE.offset)).toThrow(RangeError);
  });
});
