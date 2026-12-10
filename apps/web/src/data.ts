import { useEffect, useState } from "react";

export class DataError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function fetchData<T>(
  file: string,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${file}`, {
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

export function useData<T>(file: string | null) {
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
    void fetchData<T>(file, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted)
          setState({ data, error: null, loading: false });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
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
  }, [file, revision]);
  return { ...state, retry: () => setRevision((value) => value + 1) };
}
