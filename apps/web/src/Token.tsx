import { useState } from "react";
import type { TokenDetail } from "@overhang/core";
import { DataError, useData } from "./data";
import {
  Arrow,
  Attribution,
  Empty,
  ErrorState,
  Flags,
  Loading,
  PressureBadge,
  SectionHeading,
  TokenAvatar,
  Value,
  useSummary,
} from "./components";
import {
  DAY,
  bucketDays,
  calendarFile,
  compact,
  csv,
  date,
  download,
  explorerLink,
  sourceLink,
  flagText,
  isSolanaAddress,
  money,
  number,
  percent,
  price,
  short,
  timestamp,
} from "./lib";

function Copy({ address }: { address: string }) {
  const [status, setStatus] = useState("");
  return (
    <span className="copy-control">
      <button
        className="copy-button"
        title={address}
        aria-label={`Copy address ${short(address)}. Full address ${address}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(address);
            setStatus("Copied");
          } catch {
            setStatus("Copy unavailable");
          }
          setTimeout(() => setStatus(""), 2500);
        }}
      >
        {short(address)}{" "}
        <svg aria-hidden="true" viewBox="0 0 18 18" fill="none">
          <rect x="6" y="6" width="9" height="9" rx="1" />
          <path d="M11 3H3v8" />
        </svg>
      </button>
      <span className="copy-status" role="status">
        {status}
      </span>
    </span>
  );
}

function ReleaseChart({ detail }: { detail: TokenDetail }) {
  const summary = useSummary();
  const start = Math.floor(summary.asOfUnix / DAY);
  const rows = bucketDays(detail.year, start, 365, 7);
  const max = Math.max(...rows.map((row) => row.cliff + row.linear), 1);
  const plot = { left: 62, right: 920, top: 28, bottom: 216 };
  const step = (plot.right - plot.left) / rows.length;
  const height = plot.bottom - plot.top;
  const flags = detail.token.flags.map((flag) => flagText[flag]).join(" ");
  return (
    <figure className="chart-figure">
      <div className="chart-legend">
        <span>
          <i className="legend-cliff" /> Cliff release
        </span>
        <span>
          <i className="legend-linear" /> Gradual release
        </span>
        <span className="legend-unit">{detail.token.symbol} per week</span>
      </div>
      {detail.year.some((row) => row.cliff + row.linear > 0) ? (
        <>
          <svg
            className="release-chart"
            role="img"
            aria-label={`Scheduled ${detail.token.symbol} releases for the next 365 days, grouped by week. ${flags} A complete table follows.`}
            viewBox="0 0 940 260"
          >
            {[0, 0.5, 1].map((fraction) => (
              <g key={fraction}>
                <line
                  x1={plot.left}
                  x2={plot.right}
                  y1={plot.bottom - fraction * height}
                  y2={plot.bottom - fraction * height}
                  className="chart-grid"
                />
                <text
                  x={plot.left - 12}
                  y={plot.bottom - fraction * height + 4}
                  textAnchor="end"
                >
                  {compact(max * fraction)}
                </text>
              </g>
            ))}
            {rows.map((row, index) => (
              <g key={row.day}>
                <title>
                  {date(row.day)} UTC: {number(row.cliff)} cliff,{" "}
                  {number(row.linear)} gradual. {flags}
                </title>
                <rect
                  x={plot.left + index * step + 1}
                  y={plot.bottom - (row.linear / max) * height}
                  width={step - 3}
                  height={(row.linear / max) * height}
                  fill="#c9b79c"
                />
                <rect
                  x={plot.left + index * step + 1}
                  y={plot.bottom - ((row.linear + row.cliff) / max) * height}
                  width={step - 3}
                  height={(row.cliff / max) * height}
                  fill="#a8321e"
                />
              </g>
            ))}
            {[0, 13, 26, 39, 52].map((index) => (
              <text
                key={index}
                x={plot.left + index * step}
                y={246}
                textAnchor={index === 52 ? "end" : "start"}
              >
                {date(start + index * 7, { day: undefined, year: undefined })}
              </text>
            ))}
          </svg>
          <details className="chart-table">
            <summary>Read the release schedule as a table</summary>
            <div
              className="table-container"
              tabIndex={0}
              role="region"
              aria-label="Token schedule data table"
            >
              <table>
                <caption>Weekly token amounts. All dates are UTC.</caption>
                <thead>
                  <tr>
                    <th scope="col">Week of</th>
                    <th scope="col">Cliff</th>
                    <th scope="col">Gradual</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.day}>
                      <th scope="row">{date(row.day)}</th>
                      <td>
                        <Value token={detail.token}>{number(row.cliff)}</Value>
                      </td>
                      <td>
                        <Value token={detail.token}>{number(row.linear)}</Value>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        <Empty title="No releases scheduled in the next year">
          <p>Tokens may remain locked beyond this window.</p>
        </Empty>
      )}
      <figcaption>
        Scheduled whole tokens, grouped into seven-day windows from the snapshot
        date. The final window may be shorter. {flags} <Attribution />
      </figcaption>
      <button
        className="text-button"
        onClick={() =>
          download(
            csv(
              rows.map((row) => ({
                week_start_utc: date(row.day),
                cliff_tokens: row.cliff,
                gradual_tokens: row.linear,
              })),
              ["week_start_utc", "cliff_tokens", "gradual_tokens"],
            ),
            `${detail.token.mint}-releases.csv`,
            "text/csv;charset=utf-8",
          )
        }
      >
        Download schedule CSV <span aria-hidden="true">↓</span>
      </button>
    </figure>
  );
}

export default function Token({ mint }: { mint: string }) {
  const summary = useSummary();
  const valid = isSolanaAddress(mint);
  const resource = useData<TokenDetail>(valid ? `token/${mint}.json` : null);
  const [limit, setLimit] = useState(20);
  if (
    !valid ||
    (resource.error instanceof DataError && resource.error.status === 404)
  )
    return (
      <>
        <a className="back-link" href="#/">
          ← All unlocks
        </a>
        <Empty title="Token not found">
          <p>
            This mint is not in the current snapshot. Search by name or paste
            another mint address on the unlocks page.
          </p>
          <a className="button secondary" href="#/">
            Find a token <Arrow />
          </a>
        </Empty>
      </>
    );
  if (resource.loading)
    return <Loading label="Loading token and lock accounts" />;
  if (resource.error)
    return <ErrorState error={resource.error} retry={resource.retry} />;
  if (!resource.data) return null;
  const detail = resource.data;
  const token = detail.token;
  const next = detail.year.find(
    (row) => row.day >= Math.floor(summary.asOfUnix / DAY) && row.cliff > 0,
  );
  const locks = detail.locks.slice(0, limit);
  return (
    <>
      <a className="back-link" href="#/">
        ← All unlocks
      </a>
      <header className="token-header">
        <div className="token-title">
          <TokenAvatar token={token} />
          <div>
            <p className="eyebrow">{token.symbol} · Solana</p>
            <h1>{token.name}</h1>
            <Copy address={token.mint} />
          </div>
        </div>
        <div className="token-price">
          <span className="quiet-label">Price at snapshot</span>
          <strong>
            <Value token={token}>{price(token.priceUsd)}</Value>
          </strong>
          <PressureBadge pressure={token.pressure} />
        </div>
      </header>
      <div className="token-meta">
        <Attribution />
        <span>{timestamp(summary.asOfUnix)}</span>
      </div>
      <Flags flags={token.flags} />
      <section className="token-metrics" aria-label="Thirty-day market context">
        <article>
          <p className="eyebrow">Releasing in 30 days</p>
          <strong>
            <Value token={token}>{money(token.next30dUsd)}</Value>
          </strong>
          <p>
            <Value token={token}>{number(token.next30d)}</Value> {token.symbol}
          </p>
        </article>
        <article>
          <p className="eyebrow">Days of volume</p>
          <strong>
            <Value token={token}>{number(token.daysOfVolume30, 1)}</Value>
          </strong>
          <p>
            The next 30 days of unlocks divided by one day of trading volume.
          </p>
        </article>
        <article>
          <p className="eyebrow">Share of liquidity</p>
          <strong>
            <Value token={token}>{percent(token.liquidityShare30)}</Value>
          </strong>
          <p>The next 30 days of unlocks divided by all pool liquidity.</p>
        </article>
        <article>
          <p className="eyebrow">Still locked</p>
          <strong>
            <Value token={token}>{money(token.stillLockedUsd)}</Value>
          </strong>
          <p>
            <Value token={token}>{number(token.stillLocked)}</Value>{" "}
            {token.symbol} in <Value token={token}>{number(token.locks)}</Value>{" "}
            locks
          </p>
        </article>
      </section>
      <Attribution />
      <section className="section-spaced">
        <SectionHeading eyebrow="The schedule" title="A year of supply">
          <span className="quiet-label">Next 365 days · UTC dates</span>
        </SectionHeading>
        <ReleaseChart detail={detail} />
      </section>
      {next && (
        <aside className="calendar-callout">
          <div>
            <p className="eyebrow">The next cliff</p>
            <h2>
              {date(next.day)} <span className="quiet-label">UTC</span>
            </h2>
            <p>
              <Value token={token}>{number(next.cliff)}</Value> {token.symbol}{" "}
              becomes available. This does not imply a sale.
            </p>
          </div>
          <button
            className="button secondary"
            onClick={() =>
              download(
                calendarFile(
                  token.mint,
                  token.symbol,
                  next.day,
                  next.cliff,
                  summary.generatedAt,
                ),
                `${token.mint}-unlock.ics`,
                "text/calendar;charset=utf-8",
              )
            }
          >
            Add to my calendar <span aria-hidden="true">↓</span>
          </button>
        </aside>
      )}
      <section className="section-spaced">
        <SectionHeading eyebrow="Verify on chain" title="Behind the schedule">
          <span className="quiet-label">
            <Value token={token}>{number(detail.locksTotal)}</Value> lock
            accounts
          </span>
        </SectionHeading>
        <p className="section-description">
          {detail.locksTotal > detail.locks.length ? (
            <>
              This snapshot includes the{" "}
              <Value token={token}>{number(detail.locks.length)}</Value> largest
              of <Value token={token}>{number(detail.locksTotal)}</Value>{" "}
              locks.{" "}
            </>
          ) : null}
          Recipients can be different from token holders. Dates are UTC.
        </p>
        {locks.length ? (
          <>
            <div
              className="table-container"
              tabIndex={0}
              role="region"
              aria-label="Token schedule data table"
            >
              <table className="locks-table responsive-table">
                <caption className="sr-only">
                  Lock accounts for {token.name}. Cliff amounts are scheduled
                  amounts, and may already be released if their dates are in the
                  past.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Source / account</th>
                    <th scope="col">Recipient</th>
                    <th scope="col">Remaining tokens</th>
                    <th scope="col">Cliff date</th>
                    <th scope="col">Cliff tokens</th>
                    <th scope="col">Next release</th>
                    <th scope="col">End date</th>
                  </tr>
                </thead>
                <tbody>
                  {locks.map((lock) => (
                    <tr key={lock.id}>
                      <td data-label="Source / account">
                        <a
                          className="account-link"
                          href={sourceLink(lock.id, lock.source)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {lock.source === "streamflow"
                            ? "Streamflow"
                            : "Jupiter Lock"}{" "}
                          <Arrow diagonal />
                        </a>
                        <a
                          className="block muted"
                          href={explorerLink(lock.id)}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Lock account ${lock.id} on Solana Explorer`}
                        >
                          <small>{short(lock.id)}</small>
                        </a>
                      </td>
                      <td data-label="Recipient">
                        <Copy address={lock.recipient} />
                      </td>
                      <td data-label="Remaining tokens">
                        <Value token={token}>{number(lock.remaining)}</Value>
                      </td>
                      <td data-label="Cliff date">
                        {lock.cliffTime > 0 && lock.cliffAmount > 0
                          ? date(lock.cliffTime / DAY)
                          : "No cliff"}
                      </td>
                      <td data-label="Cliff tokens">
                        <Value token={token}>{number(lock.cliffAmount)}</Value>
                      </td>
                      <td data-label="Next release">
                        {lock.nextRelease ? (
                          <>
                            {date(lock.nextRelease.time / DAY)}
                            <small className="block muted">
                              <Value token={token}>{number(lock.nextRelease.amount)}</Value>
                            </small>
                          </>
                        ) : (
                          "Not available"
                        )}
                      </td>
                      <td data-label="End date">
                        {lock.end > 0 ? date(lock.end / DAY) : "Not available"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {detail.locks.length > limit && (
              <button
                className="button secondary more-button"
                onClick={() => setLimit(limit + 50)}
              >
                Show more locks <Arrow />
              </button>
            )}
          </>
        ) : (
          <Empty title="No lock accounts in this snapshot">
            <p>
              The token schedule may be available while individual account
              details are missing.
            </p>
          </Empty>
        )}
      </section>
    </>
  );
}
