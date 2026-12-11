import { afterEach, expect, it, vi } from "vitest";
import { DataError, SNAPSHOT_CHANGED, SnapshotChanged, fetchData } from "./data";

afterEach(() => vi.unstubAllGlobals());

const json = (value: unknown) =>
  new Response(JSON.stringify(value), {
    headers: { "Content-Type": "application/json" },
  });
const missing = () =>
  new Response('{"error":"not found"}', {
    status: 404,
    headers: { "Content-Type": "application/json" },
  });

it("recognizes a missing JSON file when a static host answers with its HTML fallback", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) =>
      String(input).includes("summary.json")
        ? json({ asOfUnix: 100 })
        : new Response("<!doctype html><title>Overhang</title>", {
            status: 200,
            headers: { "Content-Type": "text/html" },
          }),
    ),
  );
  await expect(fetchData("token/missing.json", undefined, 100)).rejects.toMatchObject({
    status: 404,
  });
  await expect(fetchData("token/missing.json", undefined, 100)).rejects.toBeInstanceOf(
    DataError,
  );
});

it("reads an empty JSON array as valid snapshot data", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json([])));
  await expect(fetchData("tokens.json", undefined, 100)).resolves.toEqual([]);
});

it("reads every file from the folder of the snapshot it belongs to", async () => {
  const fetchMock = vi.fn(async (input: string) =>
    String(input).includes("summary.json") ? json({ asOfUnix: 100 }) : json({ ok: true }),
  );
  vi.stubGlobal("fetch", fetchMock);
  await fetchData("summary.json");
  await fetchData("token/A.json", undefined, 100);
  const urls = fetchMock.mock.calls.map(([u]) => String(u));
  expect(urls[0]).toMatch(/data\/summary\.json\?t=\d+$/);
  expect(urls[1]).toMatch(/data\/100\/token\/A\.json$/);
});

it("asks the app to reload when a deploy replaced the snapshot", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) =>
      String(input).includes("summary.json") ? json({ asOfUnix: 200 }) : missing(),
    ),
  );
  const target = new EventTarget();
  const heard = vi.fn();
  target.addEventListener(SNAPSHOT_CHANGED, heard);
  vi.stubGlobal("window", target);
  await expect(fetchData("token/A.json", undefined, 100)).rejects.toBeInstanceOf(
    SnapshotChanged,
  );
  expect(heard).toHaveBeenCalledTimes(1);
});

it("keeps a plain 404 when the snapshot is still current, so an empty shard reads as empty", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) =>
      String(input).includes("summary.json") ? json({ asOfUnix: 100 }) : missing(),
    ),
  );
  await expect(fetchData("recipients/Z.json", undefined, 100)).rejects.toMatchObject({
    status: 404,
  });
});
