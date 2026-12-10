import { useMemo, useState } from "react";
import type { SearchEntry, TokenRow } from "@overhang/core";
import { useData } from "./data";
import {
  Arrow,
  Attribution,
  Empty,
  ErrorState,
  Loading,
  PressureBadge,
  SectionHeading,
  TokenIdentity,
  useSummary,
} from "./components";
import {
  DAY,
  date,
  metrics,
  money,
  number,
  percent,
  timestamp,
  tokenHref,
} from "./lib";

const MIN_CLIFF_USD = 1_000;

type Horizon = 7 | 30 | 90;
type Sort = "pressure" | "volume" | "liquidity" | "amount" | "usd";
const weight = { heavy: 3, notable: 2, light: 1 };

function Search() {
  const [query, setQuery] = useState("");
  const search = useData<SearchEntry[]>(query.trim() ? "search.json" : null);
  const matches = (search.data ?? []).filter((entry) => {
    const q = query.trim().toLowerCase();
    return (
      entry.m.toLowerCase() === q ||
      entry.n.toLowerCase().includes(q) ||
      entry.s.toLowerCase().includes(q)
    );
  });
  return (
    <div className="search-block">
      <label htmlFor="token-search">Find a token</label>
      <div className="search-input">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 5 5" />
        </svg>
        <input
          id="token-search"
          type="search"
          placeholder="Name, symbol or mint address"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
        />
        {query && (
          <button aria-label="Clear search" onClick={() => setQuery("")}>
            ×
          </button>
        )}
      </div>
      {query.trim() && (
        <div className="search-results" aria-live="polite">
          {search.loading ? (
            <Loading label="Searching tokens" />
          ) : search.error ? (
            <ErrorState error={search.error} retry={search.retry} />
          ) : matches.length ? (
            <>
              <p className="eyebrow">
                {number(matches.length)} matches
                {matches.length > 12 ? ", showing the first 12" : ""}
              </p>
              {matches.slice(0, 12).map((entry) => (
                <a
                  href={tokenHref(entry.m)}
                  key={entry.m}
                  className="search-result"
                >
                  <span>
                    <strong>{entry.n}</strong>
                    <small>
                      {entry.s} · {shortMint(entry.m)}
                    </small>
                  </span>
                  <span>
                    {entry.r ? (
                      <Arrow />
                    ) : (
                      <small className="warning-text">
                        Market data flagged
                      </small>
                    )}
                  </span>
                </a>
              ))}
            </>
          ) : (
            <p>No matching tokens in this snapshot.</p>
          )}
        </div>
      )}
    </div>
  );
}

const shortMint = (mint: string) => `${mint.slice(0, 4)}…${mint.slice(-4)}`;

export default function Home() {
  const summary = useSummary();
  const resource = useData<TokenRow[]>("tokens.json");
  const [horizon, setHorizon] = useState<Horizon>(30);
  const [pressure, setPressure] = useState("all");
  const [sort, setSort] = useState<Sort>("usd");
  const [ascending, setAscending] = useState(false);
  const [limit, setLimit] = useState(15);
  const [cliffLimit, setCliffLimit] = useState(6);
  const start = Math.floor(summary.asOfUnix / DAY);
  const tokens = useMemo(
    () => (resource.data ?? []).filter((token) => token.reliable),
    [resource.data],
  );
  const rows = useMemo(
    () =>
      tokens
        .map((token) => ({ token, ...metrics(token, horizon) }))
        .filter(
          (row) =>
            row.amount > 0 && (pressure === "all" || row.pressure === pressure),
        )
        .sort((a, b) => {
          const key = (row: typeof a) =>
            sort === "pressure"
              ? weight[row.pressure ?? "light"]
              : sort === "volume"
                ? row.volume
                : row[sort];
          const av = key(a),
            bv = key(b);
          if (av == null) return bv == null ? 0 : 1;
          if (bv == null) return -1;
          return (
            (ascending ? 1 : -1) * (av - bv) ||
            a.token.name.localeCompare(b.token.name)
          );
        }),
    [tokens, horizon, pressure, sort, ascending],
  );
  const cliffs = useMemo(
    () =>
      tokens
        .filter(
          (token) =>
            pressure === "all" || metrics(token, horizon).pressure === pressure,
        )
        .flatMap((token) =>
          token.days
            .filter(
              (day) =>
                day.cliff > 0 &&
                day.day >= start &&
                day.day < start + horizon &&
                // a $5 cliff is noise next to a $300K one; keep the calendar to releases that matter
                day.cliff * (token.priceUsd ?? 0) >= MIN_CLIFF_USD,
            )
            .map((day) => ({ token, ...day })),
        )
        .sort(
          (a, b) =>
            a.day - b.day ||
            b.cliff * (b.token.priceUsd ?? 0) -
              a.cliff * (a.token.priceUsd ?? 0),
        ),
    [tokens, start, horizon, pressure],
  );
  const sortBy = (key: Sort) => {
    setAscending(sort === key ? !ascending : false);
    setSort(key);
  };
  const heading = (label: string, key: Sort) => (
    <th
      scope="col"
      aria-sort={
        sort === key ? (ascending ? "ascending" : "descending") : "none"
      }
    >
      <button onClick={() => sortBy(key)}>
        {label}{" "}
        <span aria-hidden="true">
          {sort === key ? (ascending ? "↑" : "↓") : "↕"}
        </span>
      </button>
    </th>
  );

  return (
    <>
      <section className="home-hero">
        <div className="hero-copy">
          <p className="eyebrow">
            <span className="live-dot" /> Solana supply, in perspective
          </p>
          <h1>
            What’s coming
            <br />
            to market.
          </h1>
          <p className="hero-deck">
            In the next 30 days,{" "}
            <strong>
              {number(summary.headline.tokensUnlocking30d)} Solana tokens
            </strong>{" "}
            release supply worth{" "}
            <strong>{money(summary.headline.unlock30dUsd)}</strong> at today’s
            prices.
          </p>
          <p className="muted hero-note">
            An unlock makes tokens available. It doesn’t mean they will be sold.
          </p>
          <Attribution />
        </div>
        <aside className="hero-aside">
          <p className="eyebrow">The next 30 days</p>
          <div className="hero-stat">
            <strong>{number(summary.headline.tokensHeavy)}</strong>
            <span>
              tokens face heavy
              <br />
              unlock pressure
            </span>
          </div>
          <p>
            At least five days of trading volume, or half of their pool
            liquidity.
          </p>
          <div className="aside-bottom">
            <span>
              Read from the contracts.
              <br />
              Put in market context.
            </span>
            <a href="#/method" aria-label="Read how Overhang works">
              <Arrow />
            </a>
          </div>
          <Attribution />
        </aside>
      </section>
      <div className="dateline">
        <span>
          Snapshot{" "}
          <time dateTime={new Date(summary.asOfUnix * 1000).toISOString()}>
            {timestamp(summary.asOfUnix)}
          </time>
        </span>
        <span>
          Streamflow + Jupiter Lock{" "}
          <span className="small-dot" aria-hidden="true" /> Updated every 6
          hours
        </span>
      </div>
      <section className="workspace-section">
        <div className="workspace-toolbar">
          <div className="filters">
            <fieldset className="segmented">
              <legend className="sr-only">Unlock horizon</legend>
              {([7, 30, 90] as const).map((days) => (
                <button
                  key={days}
                  aria-pressed={horizon === days}
                  onClick={() => {
                    setHorizon(days);
                    setLimit(15);
                    setCliffLimit(6);
                  }}
                >
                  {days} days
                </button>
              ))}
            </fieldset>
            <label className="pressure-filter">
              Pressure
              <select
                value={pressure}
                onChange={(event) => {
                  setPressure(event.target.value);
                  setLimit(15);
                  setCliffLimit(6);
                }}
              >
                <option value="all">All pressure</option>
                <option value="heavy">Heavy</option>
                <option value="notable">Notable</option>
                <option value="light">Light</option>
              </select>
            </label>
          </div>
          <Search />
        </div>
        <div className="calendar-layout">
          <section className="calendar-section">
            <SectionHeading eyebrow="The calendar" title="Upcoming cliffs">
              <span className="quiet-label">One-time releases of $1,000 or more · UTC dates</span>
            </SectionHeading>
            {resource.loading ? (
              <Loading />
            ) : resource.error ? (
              <ErrorState error={resource.error} retry={resource.retry} />
            ) : cliffs.length ? (
              <>
                <div className="cliff-list">
                  {cliffs.slice(0, cliffLimit).map((row) => (
                    <div
                      className="cliff-row"
                      key={`${row.token.mint}-${row.day}`}
                    >
                      <div className="cliff-date">
                        <strong>
                          {new Date(row.day * DAY * 1000).getUTCDate()}
                        </strong>
                        <span>
                          {date(row.day, { year: undefined, day: undefined })}
                        </span>
                        <span className="sr-only">{date(row.day)} UTC</span>
                      </div>
                      <TokenIdentity token={row.token} />
                      <div className="cliff-value">
                        <strong>
                          {money(row.cliff * (row.token.priceUsd ?? 0))}
                        </strong>
                        <small>
                          {number(row.cliff)} {row.token.symbol}
                        </small>
                      </div>
                      <a
                        className="row-arrow"
                        href={tokenHref(row.token.mint)}
                        aria-label={`View ${row.token.name} unlock`}
                      >
                        <Arrow />
                      </a>
                    </div>
                  ))}
                </div>
                {cliffs.length > cliffLimit && (
                  <button
                    className="text-button more-button"
                    onClick={() => setCliffLimit(cliffLimit + 12)}
                  >
                    Show more releases{" "}
                    <span>({number(cliffs.length - cliffLimit)})</span>{" "}
                    <Arrow />
                  </button>
                )}
                <Attribution />
              </>
            ) : (
              <Empty
                title={`No cliffs in the next ${horizon} days for this filter`}
              >
                <p>
                  Tokens may still release supply gradually. Check the table
                  below.
                </p>
              </Empty>
            )}
          </section>
          <aside className="reading-note">
            <p className="eyebrow">A little context</p>
            <h2>
              A dollar figure
              <br />
              is half the story.
            </h2>
            <p>
              The same unlock can be small for a busy market and large for a
              quiet one.
            </p>
            <dl>
              <div>
                <dt>Days of volume</dt>
                <dd>
                  Unlock value divided by one day of trading. Five days means
                  five full days of today’s volume.
                </dd>
              </div>
              <div>
                <dt>Share of liquidity</dt>
                <dd>
                  Unlock value as a share of all the liquidity in the token’s
                  pools.
                </dd>
              </div>
            </dl>
            <a className="text-link" href="#/method">
              How we measure pressure <Arrow />
            </a>
          </aside>
        </div>
      </section>
      <section className="rankings">
        <SectionHeading
          eyebrow="The market context"
          title="Supply meets demand"
        >
          <span className="quiet-label">
            {number(rows.length)} tokens with releases in {horizon} days
          </span>
        </SectionHeading>
        <p className="section-description">
          Scheduled supply, measured against the market that would absorb it.
          Only tokens with reliable market data are ranked.
        </p>
        {resource.loading ? (
          <Loading />
        ) : resource.error ? (
          <ErrorState error={resource.error} retry={resource.retry} />
        ) : rows.length ? (
          <>
            <div
              className="table-container"
              tabIndex={0}
              role="region"
              aria-label="Token unlock rankings"
            >
              <table className="market-table">
                <caption className="sr-only">
                  Token unlocks in the next {horizon} days, sorted by {sort}.
                  Select a column heading to change the order.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Token</th>
                    {heading("Pressure", "pressure")}
                    {heading("Days of volume", "volume")}
                    {heading("Share of liquidity", "liquidity")}
                    {heading("Tokens released", "amount")}
                    {heading("Unlock value", "usd")}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, limit).map((row) => (
                    <tr key={row.token.mint}>
                      <td data-label="Token">
                        <TokenIdentity token={row.token} />
                      </td>
                      <td data-label="Pressure">
                        <PressureBadge pressure={row.pressure} />
                      </td>
                      <td data-label="Days of volume">
                        <span>
                          {number(row.volume, 1)}
                          <small className="cell-unit"> days</small>
                        </span>
                      </td>
                      <td data-label="Share of liquidity">
                        {percent(row.liquidity)}
                      </td>
                      <td
                        data-label="Tokens released"
                        title={String(row.amount)}
                      >
                        {number(row.amount)}
                      </td>
                      <td data-label="Unlock value" className="strong-number">
                        {money(row.usd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-bottom">
              <Attribution />
              <span>Values at snapshot prices. {horizon}-day pressure.</span>
            </div>
            {rows.length > limit && (
              <button
                className="button secondary more-button"
                onClick={() => setLimit(limit + 30)}
              >
                Show more tokens ({number(rows.length - limit)}) <Arrow />
              </button>
            )}
          </>
        ) : (
          <Empty
            title={`No unlocks in the next ${horizon} days for this filter`}
          >
            <p>Try a longer time window or another pressure level.</p>
          </Empty>
        )}
      </section>
      <a className="study-strip" href="#/study">
        <span className="eyebrow">The research</span>
        <span>What happened after past unlocks?</span>
        <span className="strip-link">
          Explore the study <Arrow />
        </span>
      </a>
    </>
  );
}
