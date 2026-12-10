import { afterEach, expect, it, vi } from "vitest";
import { DataError, fetchData } from "./data";

afterEach(() => vi.unstubAllGlobals());

it("recognizes a missing JSON file when a static host answers with its HTML fallback", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response("<!doctype html><title>Overhang</title>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        }),
      ),
  );
  await expect(fetchData("token/missing.json")).rejects.toMatchObject({
    status: 404,
  });
  await expect(fetchData("token/missing.json")).rejects.toBeInstanceOf(
    DataError,
  );
});

it("reads an empty JSON array as valid snapshot data", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response("[]", { headers: { "Content-Type": "application/json" } }),
      ),
  );
  await expect(fetchData("tokens.json")).resolves.toEqual([]);
});
