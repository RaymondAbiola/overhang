import { useState } from "react";
import { CopyLink, useViewState, ViewLink } from "./ViewLink";
import ShareImage from "./ShareImage";
import { tokenShare } from "./share-data";
import type { TokenDetail } from "@overhang/core";
import { DataError, useData } from "./data";
import PressureIndicator, { PressureKey } from "./PressureIndicator";
import { heavyReason } from "./pressure-data";
import {
  INITIAL_LOCK_ROWS,
  MIN_RELEASE_USD,
  nextMeaningfulRelease,
  releaseSchedule,
  usableMarket,
} from "./token-data";
import type { ScheduleRow } from "./token-data";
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
  calendarFile,
  compact,
  csv,
  date,
  DAY,
  download,
  explorerLink,
  flagText,
  isSolanaAddress,
  liquidityShare,
  money,
  number,
  price,
  ratio,
  short,
  sourceLink,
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

function ReleaseTakeaway({ detail }: { detail: TokenDetail }) {
  const summary = useSummary();
  const next = nextMeaningfulRelease(
    detail,
    Math.floor(summary.asOfUnix / DAY),
  );
  const token = detail.token;
  return (
    <aside
      className="token-release-takeaway"
      aria-label="Next meaningful release"
    >
      <p className="eyebrow">Next meaningful release</p>
      {next ? (
        <>
          <div className="token-release-heading">
            <h2>
              {date(next.day)} <span className="quiet-label">UTC</span>
            </h2>
            <p>
              {number(next.amount)} {token.symbol} scheduled
            </p>
          </div>
          <dl className="token-release-scale">
            <div>
              <dt>days of on-chain volume</dt>
              <dd>{ratio(next.daysOfVolume)}</dd>
            </div>
            <div>
              <dt>the liquidity in its pools</dt>
              <dd>
                {next.liquidityMultiple == null
                  ? "Not available"
                  : `${ratio(next.liquidityMultiple)}×`}
              </dd>
            </div>
          </dl>
          <p className="token-release-price">
            {money(next.usd)} at the snapshot price.
          </p>
          {next.exceedsLiquidity && (
            <p className="token-release-caveat">
              Its pools hold {money(token.liquidityUsd)}, so a sale this size
              could not happen at this price.
            </p>
          )}
          <p className="token-release-rule">
            First UTC day in the next year with at least{" "}
            {money(MIN_RELEASE_USD)} of cliff and gradual releases combined. An
            unlock does not imply a sale.
          </p>
        </>
      ) : (
        <p>
          {usableMarket(token)
            ? `No daily release of ${money(MIN_RELEASE_USD)} or more in the next year at the snapshot price. Smaller releases, if scheduled, appear below.`
            : "Market context is unavailable because this token does not have reliable, unflagged pricing. The schedule below shows token amounts."}
        </p>
      )}
      <Attribution />
      <ShareImage card={tokenShare(detail, summary)} />
    </aside>
  );
}

const periodLabel = (row: ScheduleRow) =>
  row.day === row.endDay
    ? `${date(row.day)} UTC`
    : `${date(row.day)} to ${date(row.endDay)} UTC`;

function ReleaseChart({ detail }: { detail: TokenDetail }) {
  const summary = useSummary();
  const start = Math.floor(summary.asOfUnix / DAY);
  const { state, update } = useViewState();
  const horizon = state.chart;
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const { rows, width } = releaseSchedule(detail.year, start, horizon);
  const firstRelease = Math.max(
    0,
    rows.findIndex((row) => row.cliff + row.linear > 0),
  );
  const chosen =
    selectedDay == null
      ? -1
      : rows.findIndex(
          (row) => row.day <= selectedDay && row.endDay >= selectedDay,
        );
  const index = chosen < 0 ? firstRelease : chosen;
  const selected = rows[index]!;
  const max = Math.max(...rows.map((row) => row.cliff + row.linear), 1);
  const step = 96 / rows.length;
  const flags = detail.token.flags.map((flag) => flagText[flag]).join(" ");
  const hasReleases = rows.some((row) => row.cliff + row.linear > 0);
  return (
    <figure
      className="chart-figure token-schedule-chart"
      aria-label="Token release schedule"
    >
      <div className="release-chart-toolbar">
        <div className="segmented" role="group" aria-label="Chart date range">
          {([30, 90, 365] as const).map((days) => (
            <button
              key={days}
              aria-pressed={horizon === days}
              onClick={() => {
                update({ chart: days });
                setSelectedDay(null);
              }}
            >
              {days} days
            </button>
          ))}
        </div>
        <span className="quiet-label">
          {date(start)} to {date(start + horizon - 1)} UTC
        </span>
      </div>
      <div className="chart-legend">
        <span>
          <i className="legend-cliff" /> Cliff release
        </span>
        <span>
          <i className="legend-linear" /> Gradual release
        </span>
        <span className="legend-unit">
          {detail.token.symbol} per {width === 1 ? "day" : "week"}
        </span>
      </div>
      {hasReleases ? (
        <>
          <div className="release-plot">
            <div className="release-y-axis">
              <span>
                <Value token={detail.token}>{compact(max)}</Value>
              </span>
              <span>
                <Value token={detail.token}>{compact(max / 2)}</Value>
              </span>
              <span>0</span>
            </div>
            <svg
              className="release-chart"
              width="100%"
              height="200"
              role="img"
              aria-label={`Scheduled ${detail.token.symbol} releases for the next ${horizon} days, grouped by ${width === 1 ? "day" : "week"}. ${flags} Use the controls below for exact values.`}
              onPointerDown={(event) => {
                const bounds = event.currentTarget.getBoundingClientRect();
                const point =
                  ((event.clientX - bounds.left) / bounds.width) * 100;
                const picked = Math.max(
                  0,
                  Math.min(rows.length - 1, Math.floor((point - 2) / step)),
                );
                setSelectedDay(rows[picked]!.day);
              }}
            >
              {[0, 0.5, 1].map((fraction) => (
                <line
                  key={fraction}
                  x1="2%"
                  x2="98%"
                  y1={188 - fraction * 176}
                  y2={188 - fraction * 176}
                  className="chart-grid"
                />
              ))}
              <rect
                x={`${2 + index * step}%`}
                y="4"
                width={`${step}%`}
                height="184"
                fill="#e7e1d5"
              />
              {rows.map((row, i) => (
                <g key={row.day}>
                  <rect
                    x={`${2 + i * step + step * 0.12}%`}
                    y={188 - (row.linear / max) * 176}
                    width={`${step * 0.76}%`}
                    height={(row.linear / max) * 176}
                    fill="#c9b79c"
                  />
                  <rect
                    x={`${2 + i * step + step * 0.12}%`}
                    y={188 - ((row.linear + row.cliff) / max) * 176}
                    width={`${step * 0.76}%`}
                    height={(row.cliff / max) * 176}
                    fill="#a8321e"
                  />
                </g>
              ))}
              <line
                x1={`${2 + (index + 0.5) * step}%`}
                x2={`${2 + (index + 0.5) * step}%`}
                y1="4"
                y2="188"
                stroke="#1c1b19"
                strokeDasharray="3 3"
              />
            </svg>
            <div className="release-x-axis" aria-hidden="true">
              <span>{date(start, { year: undefined })}</span>
              <span>
                {date(start + Math.floor(horizon / 2), { year: undefined })}
              </span>
              <span>{date(start + horizon - 1, { year: undefined })}</span>
            </div>
          </div>
          <p className="release-chart-help">
            Tap a bar or use the controls to inspect a release window.
          </p>
          <div
            className="release-readout"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            <p>{periodLabel(selected)}</p>
            <dl>
              <div>
                <dt>Cliff</dt>
                <dd>
                  <Value token={detail.token}>{number(selected.cliff)}</Value>
                </dd>
              </div>
              <div>
                <dt>Gradual</dt>
                <dd>
                  <Value token={detail.token}>{number(selected.linear)}</Value>
                </dd>
              </div>
              <div>
                <dt>Total {detail.token.symbol}</dt>
                <dd>
                  <Value token={detail.token}>
                    {number(selected.cliff + selected.linear)}
                  </Value>
                </dd>
              </div>
            </dl>
          </div>
          <div className="release-explorer">
            <button
              className="button secondary"
              aria-label="Previous release window"
              disabled={index === 0}
              onClick={() => setSelectedDay(rows[index - 1]!.day)}
            >
              ← Previous
            </button>
            <label>
              <span className="sr-only">Release window</span>
              <input
                type="range"
                min="0"
                max={rows.length - 1}
                step="1"
                value={index}
                aria-valuetext={`${periodLabel(selected)}: ${number(selected.cliff)} cliff, ${number(selected.linear)} gradual ${detail.token.symbol}. ${flags}`}
                onChange={(event) =>
                  setSelectedDay(rows[Number(event.target.value)]!.day)
                }
              />
            </label>
            <button
              className="button secondary"
              aria-label="Next release window"
              disabled={index === rows.length - 1}
              onClick={() => setSelectedDay(rows[index + 1]!.day)}
            >
              Next →
            </button>
          </div>
        </>
      ) : (
        <Empty title={`No releases scheduled in the next ${horizon} days`}>
          <p>
            {horizon < 365
              ? "Choose a longer view or inspect the lock accounts below."
              : "Tokens may remain locked beyond this window. Inspect the lock accounts below."}
          </p>
        </Empty>
      )}
      <details className="chart-table">
        <summary>Read the release schedule as a table</summary>
        <div
          className="table-container"
          tabIndex={0}
          role="region"
          aria-label="Token schedule data table"
        >
          <table>
            <caption>
              {width === 1 ? "Daily" : "Weekly"} token amounts. All dates are
              UTC.
            </caption>
            <thead>
              <tr>
                <th scope="col">{width === 1 ? "Date" : "Period"}</th>
                <th scope="col">Cliff</th>
                <th scope="col">Gradual</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.day}>
                  <th scope="row">
                    {row.day === row.endDay
                      ? date(row.day)
                      : `${date(row.day)} to ${date(row.endDay)}`}
                  </th>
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
      <figcaption>
        Scheduled whole tokens in {width === 1 ? "daily" : "seven-day"} windows
        from the snapshot date.
        {width === 7 && " The final window may be shorter."} {flags}{" "}
        <Attribution />
      </figcaption>
      <button
        className="text-button"
        onClick={() =>
          download(
            csv(
              rows.map((row) => ({
                period_start_utc: new Date(row.day * DAY * 1000)
                  .toISOString()
                  .slice(0, 10),
                period_end_utc: new Date(row.endDay * DAY * 1000)
                  .toISOString()
                  .slice(0, 10),
                cliff_tokens: row.cliff,
                gradual_tokens: row.linear,
              })),
              [
                "period_start_utc",
                "period_end_utc",
                "cliff_tokens",
                "gradual_tokens",
              ],
            ),
            `${detail.token.mint}-${horizon}d-releases.csv`,
            "text/csv;charset=utf-8",
          )
        }
      >
        Download {horizon}-day schedule CSV <span aria-hidden="true">↓</span>
      </button>
    </figure>
  );
}

// Perpetual futures for the token: a place to hedge before an unlock, or to short into one.
// Older snapshots carry no perp field, and a token without a Coingecko coin ID cannot be
// matched, so neither shows anything here.
function PerpMarkets({ token }: { token: TokenDetail["token"] }) {
  if (token.perps === undefined || !token.coingeckoCoinId) return null;
  const perps = token.perps;
  return (
    <section className="perp-markets" aria-labelledby="perp-markets-heading">
      <p className="eyebrow" id="perp-markets-heading">
        Perpetual futures
      </p>
      {perps ? (
        <>
          <p>
            {number(perps.markets)} live perpetual{" "}
            {perps.markets === 1 ? "market" : "markets"} on{" "}
            {number(perps.exchanges)}{" "}
            {perps.exchanges === 1 ? "exchange" : "exchanges"}, with{" "}
            {money(perps.openInterestUsd)} open interest and{" "}
            {money(perps.volume24hUsd)} traded in 24 hours. Holders can hedge
            an unlock there, and traders can short into one.
          </p>
          <ul>
            {perps.top.map((m) => (
              <li key={`${m.exchange}:${m.symbol}`}>
                {m.url ? (
                  <a href={m.url} target="_blank" rel="noreferrer">
                    {m.exchange} · {m.symbol} <Arrow diagonal />
                  </a>
                ) : (
                  <span>
                    {m.exchange} · {m.symbol}
                  </span>
                )}{" "}
                {m.openInterestUsd ? (
                  <span className="muted">
                    {money(m.openInterestUsd)} open interest
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="muted">
            Matched by Coingecko coin ID; only markets that traded in the last 2
            days. Links open each exchange&rsquo;s market page.
          </p>
          <Attribution />
        </>
      ) : (
        <p>
          No live perpetual futures market for this token in Coingecko&rsquo;s
          derivatives data.
        </p>
      )}
    </section>
  );
}

export default function Token({ mint }: { mint: string }) {
  const summary = useSummary();
  const valid = isSolanaAddress(mint);
  const resource = useData<TokenDetail>(valid ? `token/${mint}.json` : null);
  const [expandedLocks, setExpandedLocks] = useState(false);
  if (
    !valid ||
    (resource.error instanceof DataError && resource.error.status === 404)
  )
    return (
      <>
        <ViewLink className="back-link" href="#/">
          ← All unlocks
        </ViewLink>
        <Empty title="Token not found">
          <p>
            This mint is not in the current snapshot. Search by name or paste
            another mint address on the unlocks page.
          </p>
          <ViewLink className="button secondary" href="#/">
            Find a token <Arrow />
          </ViewLink>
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
  const locks = expandedLocks
    ? detail.locks
    : detail.locks.slice(0, INITIAL_LOCK_ROWS);
  return (
    <>
      <ViewLink className="back-link" href="#/">
        ← All unlocks
      </ViewLink>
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
        <CopyLink />
      </div>
      <Flags flags={token.flags} />
      <section
        className={`token-metrics${!token.reliable || token.flags.length ? " token-metrics-flagged" : ""}`}
        aria-label="Thirty-day market context"
      >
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
          <p className="eyebrow">Days of on-chain volume</p>
          <strong>
            <Value token={token}>
              {token.reliable && token.flags.length === 0 ? (
                <PressureIndicator
                  metric="volume"
                  value={token.daysOfVolume30}
                />
              ) : (
                ratio(token.daysOfVolume30)
              )}
            </Value>
          </strong>
          <p>
            The next 30 days of unlocks divided by one day of on-chain trading
            volume.
          </p>
        </article>
        <article>
          <p className="eyebrow">Share of liquidity</p>
          <strong>
            <Value token={token}>
              {token.reliable && token.flags.length === 0 ? (
                <PressureIndicator
                  metric="liquidity"
                  value={token.liquidityShare30}
                />
              ) : (
                liquidityShare(token.liquidityShare30)
              )}
            </Value>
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
      {token.reliable &&
        token.flags.length === 0 &&
        heavyReason(token.daysOfVolume30, token.liquidityShare30) && (
          <p className="token-pressure-reason">
            {heavyReason(token.daysOfVolume30, token.liquidityShare30)}
          </p>
        )}
      <PressureKey />
      <Attribution />
      <PerpMarkets token={token} />
      <section className="section-spaced">
        <ReleaseTakeaway detail={detail} />
        <SectionHeading eyebrow="The schedule" title="Supply over time">
          <span className="quiet-label">Up to a year ahead · UTC dates</span>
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
          Recipients can be different from token holders. Dates and times are
          UTC.
        </p>
        {locks.length ? (
          <>
            <div
              className="table-container"
              tabIndex={0}
              role="region"
              aria-label="Lock account audit"
              id="token-lock-audit"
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
                          aria-label={`${short(lock.id)} on Solana Explorer. Full lock account ${lock.id}`}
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
                          ? timestamp(lock.cliffTime)
                          : "No cliff"}
                      </td>
                      <td data-label="Cliff tokens">
                        <Value token={token}>{number(lock.cliffAmount)}</Value>
                      </td>
                      <td data-label="Next release">
                        {lock.nextRelease ? (
                          <span className="release-cell">
                            {timestamp(lock.nextRelease.time)}
                            <small className="block muted">
                              <Value token={token}>
                                {number(lock.nextRelease.amount)}
                              </Value>
                            </small>
                          </span>
                        ) : (
                          "Not available"
                        )}
                      </td>
                      <td data-label="End date">
                        {lock.end > 0 ? timestamp(lock.end) : "Not available"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="lock-audit-actions">
              {detail.locks.length > INITIAL_LOCK_ROWS && (
                <button
                  className="button secondary"
                  aria-expanded={expandedLocks}
                  aria-controls="token-lock-audit"
                  onClick={() => setExpandedLocks((value) => !value)}
                >
                  {expandedLocks
                    ? "Show fewer locks"
                    : `Show all ${number(detail.locks.length)} snapshot locks`}{" "}
                  <Arrow />
                </button>
              )}
              <button
                className="text-button"
                onClick={() =>
                  download(
                    JSON.stringify(
                      {
                        mint: token.mint,
                        generatedAt: summary.generatedAt,
                        asOfUnix: summary.asOfUnix,
                        locksTotal: detail.locksTotal,
                        locksIncluded: detail.locks.length,
                        locks: detail.locks,
                      },
                      null,
                      2,
                    ),
                    `${token.mint}-lock-audit.json`,
                    "application/json",
                  )
                }
              >
                Download lock audit JSON <span aria-hidden="true">↓</span>
              </button>
              <span className="quiet-label">
                Showing {number(locks.length)} of {number(detail.locks.length)}{" "}
                snapshot rows
              </span>
            </div>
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
