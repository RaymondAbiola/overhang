import { ViewLink } from "./ViewLink";
import {
  Attribution,
  PressureBadge,
  SectionHeading,
  useSummary,
} from "./components";
import { flagText, money, number, timestamp } from "./lib";

export default function Method() {
  const summary = useSummary();
  return (
    <>
      <header className="page-intro">
        <p className="eyebrow">Sources & method</p>
        <h1>
          Read the contracts.
          <br />
          Question the price.
        </h1>
        <p className="lede">
          The schedule comes from Solana. The market context comes from
          Coingecko. Here is what each can tell us, and where we draw the line.
        </p>
        <Attribution />
      </header>
      <section className="coverage-grid" aria-label="Snapshot coverage">
        {[
          ["Tokens with locks", summary.coverage.tokensWithLocks],
          ["With a market price", summary.coverage.tokensPriced],
          ["Reliable market data", summary.coverage.tokensReliable],
          ["Category exclusions", summary.coverage.tokensExcluded],
        ].map(([label, value]) => (
          <article key={label}>
            <strong>{number(value as number)}</strong>
            <span>{label}</span>
          </article>
        ))}
      </section>
      <div className="method-layout">
        <div className="prose">
          <section id="sources">
            <p className="eyebrow">01 / The sources</p>
            <h2>Two lock programs. One chain.</h2>
            <p>
              We read lock accounts directly from Solana using
              getProgramAccounts. We decode the schedules from Streamflow and
              Jupiter Lock, then calculate the tokens still locked and the
              amounts scheduled to become available each day.
            </p>
            {Object.entries(summary.sources).map(([key, source]) => (
              <div className="source-detail" key={key}>
                <h3>{key === "streamflow" ? "Streamflow" : "Jupiter Lock"}</h3>
                <p>
                  {number(source.scanned)} accounts scanned ·{" "}
                  {number(source.live)} live locks · {number(source.tokens)}{" "}
                  token mints
                </p>
                <a
                  className="address-text"
                  href={`https://explorer.solana.com/address/${source.program}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {source.program} ↗
                </a>
              </div>
            ))}
            <h3>The market around the schedule</h3>
            <p>
              Coingecko API supplies token prices, 24-hour on-chain trading
              volume, liquidity across Solana pools, fully diluted values and historical prices
              for the study. Dollar amounts use the price at the snapshot, with
              no assumption that all released tokens could be sold at that
              price.
            </p>
            <p>
              Perpetual futures come from Coingecko&rsquo;s derivatives data,
              matched to a token only through its Coingecko coin ID, never by
              ticker symbol, because small tokens often share symbols. Only
              markets that traded in the last two days with real volume count.
              A token without a Coingecko coin ID shows no perp data at all.
            </p>
            <Attribution />
          </section>
          <section id="pressure">
            <p className="eyebrow">02 / The context</p>
            <h2>Size is relative to the market.</h2>
            <p>
              <strong>Days of on-chain volume</strong> is the next 30 days of
              unlock value divided by one day of trading volume in the token’s
              Solana pools. Five days means it would take five full days of
              today’s on-chain trading to absorb that amount.
            </p>
            <p>
              Volume and liquidity come from on-chain pools only. Most long-tail
              tokens trade nowhere else, but a token also listed on centralized
              exchanges trades more than this shows, so its days of volume and
              share of liquidity overstate the pressure.
            </p>
            <p>
              <strong>Share of liquidity</strong> is the next 30 days of unlock
              value divided by all the liquidity in the token’s pools. It is a
              measure of scale, not an estimate of slippage.
            </p>
            <p>
              The home page recalculates these ratios for the selected 7, 30 or
              90 days. Token pages use 30 days.
            </p>
            <dl className="thresholds">
              <div>
                <dt>
                  <PressureBadge pressure="heavy" />
                </dt>
                <dd>
                  At least 5 days of on-chain volume, or at least 50% of
                  liquidity.
                </dd>
              </div>
              <div>
                <dt>
                  <PressureBadge pressure="notable" />
                </dt>
                <dd>
                  At least 1 day of on-chain volume, or at least 10% of
                  liquidity, below
                  heavy thresholds.
                </dd>
              </div>
              <div>
                <dt>
                  <PressureBadge pressure="light" />
                </dt>
                <dd>Below both notable thresholds.</dd>
              </div>
            </dl>
          </section>
          <section id="flags">
            <p className="eyebrow">03 / Quality before quantity</p>
            <h2>Some prices don’t travel well.</h2>
            <p>
              Flagged tokens are excluded from rankings, headline dollar figures
              and dollar charts. You can still find them in search and inspect
              their own schedules. Hover, focus or tap a flagged number to read
              the reason.
            </p>
            <dl className="flag-definitions">
              {Object.entries(flagText).map(([key, text]) => (
                <div key={key}>
                  <dt>{key.replaceAll("_", " ")}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
            <p>
              The thin-market thresholds are {money(10000)} in pool liquidity or{" "}
              {money(1000)} in daily on-chain volume. A stale price has no trade in seven
              days. A paper price has pool liquidity below one thousandth of
              fully diluted value.
            </p>
            <Attribution />
          </section>
          <section id="limits">
            <p className="eyebrow">04 / The boundaries</p>
            <h2>A schedule is not a prediction.</h2>
            <p>
              Stablecoins, liquid staking tokens, wrapped assets and bridged
              tokens are excluded using Coingecko categories. Their locks often
              represent payments or treasury movements rather than new supply
              reaching a token’s market. Native wrapped SOL is also excluded.
            </p>
            <p>
              Coverage is limited to the two supported lock programs. Exchange
              balances, other vesting programs and private agreements are
              outside this dataset. A recipient is not necessarily a seller, and
              a release does not prove a sale.
            </p>
            <p>
              Dates are shown exactly as the lock contracts store them. Some
              locks release decades from now and are effectively permanent; a
              few carry cliff dates near 1970, which are data errors and are
              left out of the study. Price history for most Solana pools in the
              Coingecko API starts in 2026, so the study mostly measures unlocks
              from mid 2026 onward.
            </p>
            <p>
              The calendar and rankings cover the snapshot’s next{" "}
              {number(summary.horizonDays)} days. Token schedules extend to 365
              days. Detail files contain at most 250 of a token’s largest locks;
              the full schedule is calculated from all decoded locks.
            </p>
            <p>
              The automation checks every hour and rebuilds once the snapshot
              is more than five hours old, so it refreshes about every six hours.
              GitHub can delay or skip scheduled runs, and a run can fail. Always check the
              snapshot timestamp. A notice appears when data is more than 36
              hours old.
            </p>
            <p>
              Latest snapshot: {timestamp(summary.asOfUnix)}. Built at{" "}
              {timestamp(Date.parse(summary.generatedAt) / 1000)}.
            </p>
            <p>
              Read the{" "}
              <ViewLink href="#/study">study method and caveats</ViewLink> for
              the historical comparison.
            </p>
          </section>
        </div>
        <aside className="method-index">
          <p className="eyebrow">On this page</p>
          <a
            href="#sources"
            onClick={(event) => {
              event.preventDefault();
              document.getElementById("sources")?.scrollIntoView();
            }}
          >
            01 Sources
          </a>
          <a
            href="#pressure"
            onClick={(event) => {
              event.preventDefault();
              document.getElementById("pressure")?.scrollIntoView();
            }}
          >
            02 Pressure
          </a>
          <a
            href="#flags"
            onClick={(event) => {
              event.preventDefault();
              document.getElementById("flags")?.scrollIntoView();
            }}
          >
            03 Reliability flags
          </a>
          <a
            href="#limits"
            onClick={(event) => {
              event.preventDefault();
              document.getElementById("limits")?.scrollIntoView();
            }}
          >
            04 Coverage & limits
          </a>
          <div className="index-note">
            <SectionHeading title="Reproducible by design." />
            <p>
              Every number on this site comes from the published snapshot. The
              study includes downloadable event rows.
            </p>
            <ViewLink href="#/study">Inspect the study →</ViewLink>
          </div>
        </aside>
      </div>
    </>
  );
}
