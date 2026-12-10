import { describe, expect, it, vi } from "vitest";
import { RpcError, getProgramAccounts, rpcCall } from "../src/rpc.ts";

const ok = (result: unknown) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), { status: 200 });
const fast = { backoffMs: 1, timeoutMs: 1_000 };

describe("rpcCall", () => {
  it("retries a dropped socket and then succeeds", async () => {
    const f = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("fetch failed: other side closed"))
      .mockResolvedValueOnce(ok(42));
    await expect(rpcCall("u", "getSlot", [], { ...fast, fetchImpl: f })).resolves.toBe(42);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("retries HTTP 429 and 5xx", async () => {
    const f = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockResolvedValueOnce(ok("done"));
    await expect(rpcCall("u", "m", [], { ...fast, fetchImpl: f })).resolves.toBe("done");
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("does not retry a real JSON-RPC error", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: "Invalid params" } })),
    );
    await expect(rpcCall("u", "m", [], { ...fast, fetchImpl: f })).rejects.toBeInstanceOf(RpcError);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("gives up after the retry budget", async () => {
    const f = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("fetch failed"));
    await expect(rpcCall("u", "m", [], { ...fast, retries: 2, fetchImpl: f })).rejects.toThrow("fetch failed");
    expect(f).toHaveBeenCalledTimes(3);
  });
});

describe("getProgramAccounts", () => {
  it("sends the slice and filters and decodes base64 data", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(ok([{ pubkey: "P", account: { data: ["AQID", "base64"] } }]));
    const out = await getProgramAccounts("u", "prog", { offset: 4, length: 3 }, [{ memcmp: { offset: 1, bytes: "1" } }], { fetchImpl: f });
    expect(out.map((a) => ({ pubkey: a.pubkey, bytes: [...a.data] }))).toEqual([{ pubkey: "P", bytes: [1, 2, 3] }]);
    const body = JSON.parse(f.mock.calls[0]![1]!.body as string);
    expect(body.params).toEqual(["prog", { encoding: "base64", dataSlice: { offset: 4, length: 3 }, filters: [{ memcmp: { offset: 1, bytes: "1" } }] }]);
  });
});
