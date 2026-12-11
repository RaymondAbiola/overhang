import { describe, expect, it } from "vitest";
import { sampleShard } from "../src/sample.ts";

describe("sampleShard", () => {
  it("keeps every wallet findable when its token has no page in the sample", () => {
    const cut = sampleShard(
      { w1: ["A", "B"], w2: ["B"] },
      { w3: [{ m: "C", s: "C", r: "no_price", n: 2 }], w2: [{ m: "D", s: null, r: "no_market", n: 1 }] },
      new Set(["A"]),
      new Map([["B", "BEE"]]),
    );
    expect(cut.recipients).toEqual({ w1: ["A"] });
    expect(cut.others).toEqual({
      w1: [{ m: "B", s: "BEE", r: "not_in_sample", n: null }],
      w2: [{ m: "D", s: null, r: "no_market", n: 1 }, { m: "B", s: "BEE", r: "not_in_sample", n: null }],
      w3: [{ m: "C", s: "C", r: "no_price", n: 2 }],
    });
  });
});
