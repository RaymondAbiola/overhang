import { describe, expect, it } from "vitest";
import { utcDay } from "../src/index.ts";

describe("utcDay", () => {
  it("puts the last second of a day and the first of the next on different days", () => {
    expect(utcDay(86_399)).toBe(0);
    expect(utcDay(86_400)).toBe(1);
  });
});
