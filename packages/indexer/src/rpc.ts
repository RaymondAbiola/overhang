export interface RpcOptions {
  retries?: number;
  timeoutMs?: number;
  backoffMs?: number;
  fetchImpl?: typeof fetch;
}

export class RpcError extends Error {
  constructor(
    message: string,
    readonly method: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

// JSON-RPC over fetch with retries. Public endpoints drop sockets after large
// responses and return 429 under load, so both are retried with backoff; a
// JSON-RPC error that is not a rate limit is not.
export async function rpcCall<T>(url: string, method: string, params: unknown[], opts: RpcOptions = {}): Promise<T> {
  const retries = opts.retries ?? 4;
  const timeoutMs = opts.timeoutMs ?? 240_000;
  const backoffMs = opts.backoffMs ?? 2_000;
  const doFetch = opts.fetchImpl ?? fetch;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, backoffMs * 2 ** (attempt - 1)));
    try {
      const res = await doFetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429 || res.status >= 500) {
        throw new RpcError(`${method}: HTTP ${res.status}`, method, true);
      }
      if (!res.ok) throw new RpcError(`${method}: HTTP ${res.status}`, method, false);
      const body = (await res.json()) as { result?: T; error?: { code?: number; message?: string } };
      if (body.error) {
        const limited = body.error.code === 429 || /rate|too many/i.test(body.error.message ?? "");
        throw new RpcError(`${method}: ${body.error.code} ${body.error.message}`, method, limited);
      }
      if (body.result === undefined) throw new RpcError(`${method}: empty result`, method, true);
      return body.result;
    } catch (err) {
      lastErr = err;
      if (err instanceof RpcError && !err.retryable) throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export interface ProgramAccount {
  pubkey: string;
  data: Uint8Array;
}

type Filter = { memcmp: { offset: number; bytes: string } } | { dataSize: number };

export async function getProgramAccounts(
  url: string,
  program: string,
  slice: { offset: number; length: number },
  filters: readonly Filter[],
  opts?: RpcOptions,
): Promise<ProgramAccount[]> {
  const raw = await rpcCall<{ pubkey: string; account: { data: [string, string] } }[]>(
    url,
    "getProgramAccounts",
    [program, { encoding: "base64", dataSlice: slice, filters }],
    opts,
  );
  return raw.map((a) => ({ pubkey: a.pubkey, data: Buffer.from(a.account.data[0], "base64") }));
}
