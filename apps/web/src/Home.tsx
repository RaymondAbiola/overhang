import { useEffect, useMemo, useState } from "react";
import type {
  Pressure,
  SearchEntry,
  TokenDetail,
  TokenRow,
} from "@overhang/core";
import { rankingPage, useIsPhone } from "./use-phone";
import { useData } from "./data";
import PressureIndicator, { PressureKey } from "./PressureIndicator";
import ReleaseTimeline from "./ReleaseTimeline";
import { CopyLink, useViewState, ViewLink } from "./ViewLink";
import ShareImage from "./ShareImage";
import { cliffShare } from "./share-data";
import { dailyReleases, largestReleaseDays } from "./timeline-data";
import { heavyReason } from "./pressure-data";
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
import { date, DAY, money, number, ratio, timestamp, tokenHref } from "./lib";
import {
  MIN_CLIFF_USD,
  RANKING_PRESETS,
  rankedTokens,
  cliffContext,
  heaviestCliff,
  isSelfLockedRelease,
  upcomingCliffs,
} from "./home-data";
import type { RankingSort, UpcomingCliff } from "./home-data";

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
                <ViewLink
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
                </ViewLink>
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

function OpeningRelease({
  cliff,
  loading,
  error,
  retry,
}: {
  cliff: UpcomingCliff | undefined;
  loading: boolean;
  error: Error | null;
  retry: () => void;
}) {
  const summary = useSummary();
  const detail = useData<TokenDetail>(
    cliff ? `token/${cliff.token.mint}.json` : null,
  );
  const context = cliff ? cliffContext(cliff) : null;
  const selfLocked =
    cliff && detail.data ? isSelfLockedRelease(cliff, detail.data) : false;
  return (
    <aside
      className="opening-release"
      aria-label="The heaviest cliff, next 30 days"
    >
      <div className="opening-release-heading">
        <p className="eyebrow">The heaviest cliff, next 30 days</p>
        <span>At least {money(MIN_CLIFF_USD)} · ranked by days of on-chain volume</span>
      </div>
      {loading ? (
        <div className="opening-release-state" role="status">
          <span className="sr-only">Loading the heaviest cliff</span>
          <div className="skeleton" aria-hidden="true" />
          <div className="skeleton" aria-hidden="true" />
        </div>
      ) : error ? (
        <div className="opening-release-state" role="alert">
          <p>We couldn’t load the heaviest cliff.</p>
          <button className="text-button" onClick={retry}>
            Try again <Arrow />
          </button>
        </div>
      ) : cliff && context ? (
        <>
          <div className="opening-release-token">
            <TokenIdentity token={cliff.token} />
            <time
              dateTime={new Date(cliff.day * DAY * 1000)
                .toISOString()
                .slice(0, 10)}
            >
              {date(cliff.day)} UTC
            </time>
          </div>
          <dl className="opening-release-values">
            <div className="opening-release-lead">
              <dt>days of on-chain volume</dt>
              <dd title={`${ratio(cliff.daysOfVolume)} days`}>
                {ratio(cliff.daysOfVolume)}
              </dd>
            </div>
            {context.liquidityMultiple != null && (
              <div className="opening-release-scale opening-release-liquidity">
                <dt>the liquidity in its pools</dt>
                <dd>{ratio(context.liquidityMultiple)}×</dd>
              </div>
            )}
            {context.supplyShare != null && (
              <div className="opening-release-scale opening-release-supply">
                <dt>of total supply</dt>
                <dd>{number(context.supplyShare * 100)}%</dd>
              </div>
            )}
          </dl>
          <p className="opening-release-price">
            {money(cliff.usd)} at the snapshot price.
          </p>
          {context.exceedsLiquidity && (
            <p className="opening-release-caveat">
              Its pools hold {money(cliff.token.liquidityUsd)}, so a sale this
              size could not happen at this price.
            </p>
          )}
          {selfLocked && (
            <p className="opening-release-self-locks">
              Locked by the wallets that receive it.
            </p>
          )}
          {cliff.token.perps && (
            <p className="opening-release-self-locks">
              Perpetual futures trade on {number(cliff.token.perps.markets)}{" "}
              {cliff.token.perps.markets === 1 ? "market" : "markets"}.
            </p>
          )}
          <div className="opening-release-footer">
            <Attribution />
            <ViewLink href={tokenHref(cliff.token.mint)}>
              View token <Arrow />
            </ViewLink>
          </div>
          <ShareImage card={cliffShare(cliff, summary)} />
        </>
      ) : (
        <div className="opening-release-state">
          <p>
            No cliffs of {money(MIN_CLIFF_USD)} or more with usable trading
            volume in the next 30 days.
          </p>
          <p>Gradual releases are listed in the table below.</p>
        </div>
      )}
    </aside>
  );
}

export default function Home() {
  const summary = useSummary();
  const resource = useData<TokenRow[]>("tokens.json");
  const { state, update } = useViewState();
  const { horizon, pressure, sort, ascending } = state;
  const phone = useIsPhone();
  const page = rankingPage(phone);
  const [limit, setLimit] = useState(page.first);
  // crossing the breakpoint (rotating a phone, resizing) starts the list over at the right size
  useEffect(() => setLimit(page.first), [page.first]);
  const [cliffLimit, setCliffLimit] = useState(6);
  const start = Math.floor(summary.asOfUnix / DAY);
  const tokens = useMemo(
    () => (resource.data ?? []).filter((token) => token.reliable),
    [resource.data],
  );
  const days = useMemo(
    () => dailyReleases(tokens, start, horizon, pressure),
    [tokens, start, horizon, pressure],
  );
  const selectedDay = state.day ?? largestReleaseDays(days)[0]?.day ?? start;
  const rows = useMemo(
    () => rankedTokens(tokens, start, horizon, pressure, sort, ascending),
    [tokens, start, horizon, pressure, sort, ascending],
  );
  const cliffs = useMemo(
    () => upcomingCliffs(tokens, start, horizon, pressure),
    [tokens, start, horizon, pressure],
  );
  const openingCliff = useMemo(
    () => heaviestCliff(tokens, start),
    [tokens, start],
  );
  const sortBy = (key: RankingSort) => {
    update({ sort: key, ascending: sort === key ? !ascending : false });
    setLimit(page.first);
  };
  const heading = (label: string, key: RankingSort) => (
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
            Next 30 days:{" "}
            <strong>{money(summary.headline.unlock30dUsd)}</strong> scheduled
            across{" "}
            <strong>
              {number(summary.headline.tokensUnlocking30d)} Solana tokens.
            </strong>
          </p>
          <p className="hero-pressure">
            <strong>{number(summary.headline.tokensHeavy)}</strong> tokens face{" "}
            <ViewLink href="#/method">
              heavy 30-day pressure <Arrow diagonal />
            </ViewLink>
          </p>
          <p className="muted hero-note">
            At snapshot prices. An unlock does not imply a sale.
          </p>
          <Attribution />
        </div>
        <OpeningRelease
          cliff={openingCliff}
          loading={resource.loading}
          error={resource.error}
          retry={resource.retry}
        />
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
          <span className="small-dot" aria-hidden="true" /> Refreshed about
          every 6 hours
        </span>
        <CopyLink day={resource.data ? selectedDay : undefined} />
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
                    update({ horizon: days, day: null });
                    setLimit(page.first);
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
                  update({
                    pressure: event.target.value as Pressure | "all",
                    day: null,
                  });
                  setLimit(page.first);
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
        <ReleaseTimeline
          key={`${start}-${horizon}-${pressure}`}
          days={days}
          start={start}
          horizon={horizon}
          pressure={pressure}
          selectedDay={selectedDay}
          onSelectDay={(day) => update({ day })}
          loading={resource.loading}
          error={resource.error}
          retry={resource.retry}
        />
        <div className="calendar-layout">
          <section className="calendar-section">
            <SectionHeading eyebrow="The calendar" title="Upcoming cliffs">
              <span className="quiet-label">
                One-time releases of $1,000 or more · UTC dates
              </span>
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
                        <strong>{money(row.usd)}</strong>
                        <small>
                          {number(row.cliff)} {row.token.symbol}
                        </small>
                      </div>
                      <ViewLink
                        className="row-arrow"
                        href={tokenHref(row.token.mint)}
                        aria-label={`View ${row.token.name} unlock`}
                      >
                        <Arrow />
                      </ViewLink>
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
                <dt>Days of on-chain volume</dt>
                <dd>
                  Unlock value divided by one day of trading in the token’s
                  Solana pools. Centralized exchange volume is not counted.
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
            <ViewLink className="text-link" href="#/method">
              How we measure pressure <Arrow />
            </ViewLink>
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
        <PressureKey />
        <div
          className="ranking-presets"
          role="group"
          aria-label="Sort rankings"
        >
          {RANKING_PRESETS.map((preset) => (
            <button
              key={preset.sort}
              aria-pressed={
                sort === preset.sort && ascending === preset.ascending
              }
              onClick={() => {
                update({ sort: preset.sort, ascending: preset.ascending });
                setLimit(page.first);
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <p className="ranking-order" role="status">
          {sort === "pressure" && !ascending
            ? "Pressure compares each metric with its heavy threshold, then ranks by the larger relative value."
            : sort === "cliff" && ascending
              ? `Earliest ${money(MIN_CLIFF_USD)}+ cliff in the selected ${horizon} days first. Tokens without one follow.`
              : sort === "usd" && !ascending
                ? `Total dollar releases in the selected ${horizon} days, largest first.`
                : `Sorted by ${sort === "volume" ? "days of on-chain volume" : sort === "liquidity" ? "share of liquidity" : sort === "amount" ? "tokens released" : sort}, ${ascending ? "lowest" : "highest"} first.`}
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
                  Token unlocks in the next {horizon} days, sorted by{" "}
                  {sort === "cliff" ? "next qualifying cliff date" : sort},{" "}
                  {ascending ? "ascending" : "descending"}. Select a preset or
                  column heading to change the order.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Token</th>
                    {heading("Pressure", "pressure")}
                    {heading("Days of on-chain volume", "volume")}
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
                        <small className="ranking-next-cliff">
                          {row.nextCliff ? (
                            <>
                              Next {money(MIN_CLIFF_USD)}+ cliff:{" "}
                              <time
                                dateTime={new Date(
                                  row.nextCliff.day * DAY * 1000,
                                )
                                  .toISOString()
                                  .slice(0, 10)}
                              >
                                {date(row.nextCliff.day)}
                              </time>{" "}
                              UTC
                            </>
                          ) : (
                            <>No {money(MIN_CLIFF_USD)}+ cliff in this window</>
                          )}
                        </small>
                      </td>
                      <td data-label="Pressure">
                        <PressureBadge pressure={row.pressure} />
                        {row.pressure === "heavy" && (
                          <small className="pressure-reason">
                            {heavyReason(row.volume, row.liquidity)}
                          </small>
                        )}
                      </td>
                      <td data-label="Days of on-chain volume">
                        <PressureIndicator metric="volume" value={row.volume} />
                      </td>
                      <td data-label="Share of liquidity">
                        <PressureIndicator
                          metric="liquidity"
                          value={row.liquidity}
                        />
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
                onClick={() => setLimit(limit + page.more)}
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
      <ViewLink className="study-strip" href="#/study">
        <span className="eyebrow">The research</span>
        <span>What happened after past unlocks?</span>
        <span className="strip-link">
          Explore the study <Arrow />
        </span>
      </ViewLink>
    </>
  );
}
