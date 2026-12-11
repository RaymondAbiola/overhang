import { useEffect, useRef, useState } from "react";
import { getWallets } from "@wallet-standard/app";
import { StandardConnect, StandardEvents } from "@wallet-standard/features";
import type {
  StandardConnectFeature,
  StandardEventsFeature,
} from "@wallet-standard/features";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import type { OtherRecipientIndex, RecipientIndex, TokenDetail } from "@overhang/core";
import { DataError, SnapshotChanged, fetchData } from "./data";
import {
  Arrow,
  Attribution,
  Empty,
  ErrorState,
  Flags,
  Loading,
  SectionHeading,
  TokenIdentity,
  Value,
  useSummary,
} from "./components";
import { date, explorerLink, isSolanaAddress, number, short } from "./lib";

function isConnectable(
  wallet: Wallet,
): wallet is Wallet & {
  features: StandardConnectFeature & Wallet["features"];
} {
  return (
    StandardConnect in wallet.features &&
    wallet.chains.some((chain) => chain.startsWith("solana:"))
  );
}

export default function Me() {
  const summary = useSummary();
  const snapshot = summary.asOfUnix;
  const [wallets, setWallets] = useState<readonly Wallet[]>([]);
  const [connected, setConnected] = useState<Wallet | null>(null);
  const [accounts, setAccounts] = useState<readonly WalletAccount[]>([]);
  const [input, setInput] = useState("");
  const [address, setAddress] = useState("");
  const [validation, setValidation] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [connecting, setConnecting] = useState("");
  const [data, setData] = useState<TokenDetail[] | null>(null);
  const [others, setOthers] = useState<OtherRecipientIndex[string]>([]);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const lookupRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const registry = getWallets();
    const update = () => setWallets(registry.get().filter(isConnectable));
    update();
    const offRegister = registry.on("register", update),
      offUnregister = registry.on("unregister", update);
    return () => {
      offRegister();
      offUnregister();
    };
  }, []);
  useEffect(() => {
    if (!connected || !(StandardEvents in connected.features)) return;
    const events = connected.features[
      StandardEvents
    ] as StandardEventsFeature[typeof StandardEvents];
    return events.on("change", (change) => {
      if (!change.accounts) return;
      const next = change.accounts.filter((account) =>
        account.chains.some((chain) => chain.startsWith("solana:")),
      );
      setAccounts(next);
      const account = next[0];
      setAddress(account?.address ?? "");
      setInput(account?.address ?? "");
      if (!account) setConnected(null);
    });
  }, [connected]);
  useEffect(() => {
    if (!address) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setData(null);
    setOthers([]);
    // a shard that does not exist just means no wallet in it has entries
    const orEmpty = <T,>(file: string, empty: T) =>
      fetchData<T>(file, controller.signal, snapshot).catch((err: unknown) => {
        if (err instanceof DataError && err.status === 404) return empty;
        throw err;
      });
    void Promise.all([
      orEmpty<RecipientIndex>(`recipients/${address[0]}.json`, {}),
      orEmpty<OtherRecipientIndex>(`others/${address[0]}.json`, {}),
    ])
      .then(async ([index, otherIndex]) => {
        const mints = index[address] ?? [];
        const results = await Promise.all(
          mints.map((mint) =>
            fetchData<TokenDetail>(`token/${mint}.json`, controller.signal, snapshot),
          ),
        );
        if (!controller.signal.aborted) {
          setData(results);
          setOthers(otherIndex[address] ?? []);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        // a newer snapshot is loading; this page starts over with it
        if (err instanceof SnapshotChanged) return;
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err
              : new Error("Recipient data could not be loaded."),
          );
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [address, revision, snapshot]);
  const connect = async (wallet: Wallet) => {
    if (!isConnectable(wallet)) return;
    setConnecting(wallet.name);
    setConnectionError("");
    try {
      const result = await wallet.features[StandardConnect].connect();
      const solana = result.accounts.filter((account) =>
        account.chains.some((chain) => chain.startsWith("solana:")),
      );
      const account = solana[0];
      if (!account || !isSolanaAddress(account.address))
        throw new Error("The wallet did not share a Solana address.");
      setConnected(wallet);
      setAccounts(solana);
      setInput(account.address);
      setAddress(account.address);
      setValidation("");
    } catch {
      setConnectionError(
        "Connection wasn’t completed. You can try again or paste a public address below.",
      );
    } finally {
      setConnecting("");
    }
  };
  return (
    <>
      <header className="page-intro">
        <p className="eyebrow">My unlocks</p>
        <h1>
          Supply with
          <br />
          your name on it.
        </h1>
        <p className="lede">
          Find the tokens a wallet is scheduled to receive from lock contracts.
        </p>
      </header>
      <div className="wallet-layout">
        <section className="wallet-panel">
          <p className="eyebrow">Use your wallet</p>
          <h2>A public address is enough.</h2>
          <p>
            Connect to share your Solana address. Overhang never requests a
            signature or transaction.
          </p>
          {connected ? (
            <div className="connected-wallet">
              <span className="pressure light">
                <span />
                {connected.name} connected
              </span>
              <p className="address-text">{address}</p>
              {accounts.length > 1 && (
                <label>
                  Account
                  <select
                    value={address}
                    onChange={(event) => {
                      setAddress(event.target.value);
                      setInput(event.target.value);
                    }}
                  >
                    {accounts.map((account) => (
                      <option key={account.address} value={account.address}>
                        {account.label ?? short(account.address)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                className="text-button"
                onClick={() => {
                  setConnected(null);
                  setAccounts([]);
                  setAddress("");
                  setInput("");
                }}
              >
                Forget this address
              </button>
            </div>
          ) : wallets.length ? (
            <div className="wallet-buttons">
              {wallets.map((wallet) => (
                <button
                  disabled={!!connecting}
                  className="button secondary"
                  key={wallet.name}
                  onClick={() => void connect(wallet)}
                >
                  {connecting === wallet.name
                    ? "Connecting…"
                    : `Connect ${wallet.name}`}{" "}
                  <Arrow />
                </button>
              ))}
            </div>
          ) : (
            <div className="wallet-unavailable">
              <p>No compatible wallet detected.</p>
              <p className="muted">
                Phantom, Solflare and Backpack can connect through Wallet
                Standard when installed. You can also paste any public address.
              </p>
            </div>
          )}
          {connectionError && (
            <p role="alert" className="warning-text">
              {connectionError}
            </p>
          )}
        </section>
        <section className="wallet-panel paste-panel">
          <p className="eyebrow">Or look up any wallet</p>
          <h2>Follow an address.</h2>
          <p>Check a public wallet without connecting one.</p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const next = input.trim();
              if (!isSolanaAddress(next)) {
                setValidation("Enter a valid 32-byte Solana public address.");
                return;
              }
              setValidation("");
              setConnected(null);
              setAccounts([]);
              setAddress(next);
              setRevision((value) => value + 1);
              requestAnimationFrame(() => lookupRef.current?.focus());
            }}
          >
            <label htmlFor="wallet-address">Solana wallet address</label>
            <input
              id="wallet-address"
              className="address-input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Paste a public address"
              spellCheck={false}
              autoComplete="off"
              aria-invalid={!!validation}
              aria-describedby={validation ? "address-error" : undefined}
            />
            {validation && (
              <p id="address-error" className="warning-text" role="alert">
                {validation}
              </p>
            )}
            <button className="button" type="submit">
              Find unlocks <Arrow />
            </button>
          </form>
        </section>
      </div>
      {address && (
        <section
          className="section-spaced wallet-results"
          ref={lookupRef}
          tabIndex={-1}
        >
          <SectionHeading
            eyebrow="Recipient lookup"
            title={`Unlocks for ${short(address)}`}
          />
          <p className="address-text muted">{address}</p>
          {loading ? (
            <Loading label="Looking up recipient locks" />
          ) : error ? (
            <ErrorState
              error={error}
              retry={() => setRevision((value) => value + 1)}
            />
          ) : data?.length || others.length ? (
            <>
              {data?.length ? (
                <p className="section-description">
                  These tokens have locks for this recipient. The schedule on each
                  token page includes all recipients. A snapshot includes only the
                  largest locks per token.
                </p>
              ) : null}
              {(data ?? []).map((detail) => {
                const locks = detail.locks.filter(
                  (lock) => lock.recipient === address,
                );
                return (
                  <article className="recipient-token" key={detail.token.mint}>
                    <TokenIdentity token={detail.token} />
                    <Flags flags={detail.token.flags} />
                    {locks.length ? (
                      <div className="recipient-locks">
                        {locks.map((lock) => (
                          <div key={lock.id}>
                            <p>
                              <strong>
                                <Value token={detail.token}>
                                  {number(lock.remaining)}
                                </Value>{" "}
                                {detail.token.symbol}
                              </strong>{" "}
                              remaining
                            </p>
                            <p className="muted">
                              {lock.nextRelease ? (
                                <>
                                  Next release {date(lock.nextRelease.time / 86400)} UTC
                                  ·{" "}
                                  <Value token={detail.token}>
                                    {number(lock.nextRelease.amount)}
                                  </Value>{" "}
                                  tokens
                                  {lock.nextRelease.time === lock.cliffTime ? " (cliff)" : ""}
                                </>
                              ) : lock.cliffAmount > 0 &&
                              lock.cliffTime > summary.asOfUnix ? (
                                <>
                                  Next cliff {date(lock.cliffTime / 86400)} UTC
                                  ·{" "}
                                  <Value token={detail.token}>
                                    {number(lock.cliffAmount)}
                                  </Value>{" "}
                                  tokens
                                </>
                              ) : (
                                <>
                                  No upcoming cliff in this lock. Schedule ends{" "}
                                  {date(lock.end / 86400)} UTC.
                                </>
                              )}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="muted">
                        This recipient has locks outside the largest accounts
                        included in the detail file. Open the token for the full
                        token schedule.
                      </p>
                    )}
                  </article>
                );
              })}
              {data?.length ? <Attribution /> : null}
              {others.length > 0 && (
                <div className="recipient-others">
                  <h3>Other locks for this wallet</h3>
                  <p className="section-description">
                    This wallet also receives locks in these tokens. They have
                    no token page here; the reason is next to each.
                  </p>
                  <ul>
                    {others.map((o) => (
                      <li key={o.m}>
                        <a href={explorerLink(o.m)} target="_blank" rel="noreferrer">
                          {o.s ?? short(o.m)} <Arrow diagonal />
                        </a>{" "}
                        <span className="muted">
                          {o.n != null &&
                            `${number(o.n)} ${o.n === 1 ? "lock" : "locks"} · `}
                          {o.r === "excluded"
                            ? "excluded category (stablecoin, staked, wrapped or bridged asset)"
                            : o.r === "no_price"
                              ? "no current Coingecko price"
                              : o.r === "not_in_sample"
                                ? "has a page in the full snapshot, not in this offline sample"
                                : "not listed on Coingecko"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <Empty title="No locks for this wallet in the snapshot">
              <p>
                This address is not listed as a lock recipient in the current
                data. A wallet’s ordinary token holdings are not included.
              </p>
            </Empty>
          )}
        </section>
      )}
    </>
  );
}
