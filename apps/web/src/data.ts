import { useContext, useEffect, useState } from "react";
import { SummaryContext } from "./components";

export class DataError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// A deploy replaced the snapshot this page was showing. The app reloads the
// summary when it sees SNAPSHOT_CHANGED; pages wait instead of showing an error.
export class SnapshotChanged extends Error {}
export const SNAPSHOT_CHANGED = "overhang:snapshot-changed";

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${path}`, {
    signal,
    cache: "no-cache",
  });
  if (!response.ok)
    throw new DataError(
      response.status,
      response.status === 404
        ? "This snapshot file is not available."
        : "The snapshot could not be loaded.",
    );
  // Static hosts can answer missing files with their HTML fallback and status 200.
  if (response.headers.get("content-type")?.includes("text/html")) {
    throw new DataError(404, "This snapshot file is not available.");
  }
  return response.json() as Promise<T>;
}

// The query keeps a CDN from answering with an older summary than the files it names.
const latestSummary = <T>(signal?: AbortSignal) =>
  get<T>(`summary.json?t=${Date.now()}`, signal);

// Every file except summary.json lives in the folder of the snapshot it belongs
// to, so figures and the summary that labels them always come from one snapshot.
export async function fetchData<T>(
  file: string,
  signal?: AbortSignal,
  snapshot?: number,
): Promise<T> {
  if (file === "summary.json") return latestSummary<T>(signal);
  if (snapshot == null) throw new Error("The snapshot summary is not loaded.");
  try {
    return await get<T>(`${snapshot}/${file}`, signal);
  } catch (err) {
    if (!(err instanceof DataError && err.status === 404)) throw err;
    // a deploy removes the previous snapshot's folder
    const latest = await latestSummary<{ asOfUnix?: unknown }>(signal).catch(
      () => null,
    );
    if (!latest || latest.asOfUnix === snapshot) throw err;
    if (typeof window !== "undefined")
      window.dispatchEvent(new Event(SNAPSHOT_CHANGED));
    throw new SnapshotChanged("A newer snapshot was published.");
  }
}

export function useData<T>(file: string | null) {
  const snapshot = useContext(SummaryContext)?.asOfUnix;
  const [state, setState] = useState<{
    data: T | null;
    error: Error | null;
    loading: boolean;
  }>({ data: null, error: null, loading: !!file });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!file) {
      setState({ data: null, error: null, loading: false });
      return;
    }
    const controller = new AbortController();
    setState({ data: null, error: null, loading: true });
    void fetchData<T>(file, controller.signal, snapshot)
      .then((data) => {
        if (!controller.signal.aborted)
          setState({ data, error: null, loading: false });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || error instanceof SnapshotChanged)
          return;
        setState({
          data: null,
          error:
            error instanceof Error
              ? error
              : new Error("Data could not be loaded."),
          loading: false,
        });
      });
    return () => controller.abort();
  }, [file, snapshot, revision]);
  return { ...state, retry: () => setRevision((value) => value + 1) };
}
