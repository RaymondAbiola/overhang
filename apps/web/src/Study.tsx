import type { StudyResult } from "@overhang/core";
import { CopyLink } from "./ViewLink";
import ShareImage from "./ShareImage";
import { studyShare } from "./share-data";
import { useData } from "./data";
import {
  WINDOW_KEYS,
  comparisonScale,
  hasObservations,
  isClear,
  leadingWindow,
  usableGap,
  usableSummary,
  validInterval,
  windowLabel,
} from "./study-data";
import type { WindowKey } from "./study-data";
import {
  Attribution,
  Empty,
  ErrorState,
  Loading,
  SectionHeading,
  useSummary,
} from "./components";
import {
  csv,
  date,
  download,
  logPercent,
  money,
  number,
  percent,
  timestamp,
  withArticle,
} from "./lib";

const skipLabels: Record<string, string> = {
  no_market: "No usable market data",
  excluded: "Excluded token category",
  missing_prices: "Incomplete price history",
  thin_trading: "Too few days of meaningful trading",
  too_small: "Unlock below the minimum dollar value",
  under_1pct_of_supply: "Unlock below the minimum share of supply",
  overlaps_earlier_event: "Too close to an earlier cliff",
  no_ordinary_window: "No ordinary window for the same token",
  cliff_before_solana_mainnet:
    "Cliff dated before Solana mainnet (a data error)",
  history_error: "Price history request failed",
};

function Comparison({ study, lead }: { study: StudyResult; lead: WindowKey }) {
  const scale = comparisonScale(study);
  const zero = scale.position(0);
  const groups = WINDOW_KEYS.map((key) => ({
    key,
    label: windowLabel(key, study.params),
    rows: [
      {
        label: "Around unlocks",
        summary: study.summary.events[key],
        color: "#1f5b47",
        ordinary: false,
      },
      {
        label: "Ordinary days",
        summary: study.summary.placebo[key],
        color: "#706a61",
        ordinary: true,
      },
    ],
    gap: study.summary.gap[key],
  }));
  return (
    <figure className="study-comparison" aria-labelledby="study-chart-title">
      <h2 className="eyebrow" id="study-chart-title">
        Median return relative to SOL, by window
      </h2>
      <div className="study-chart-groups">
        {groups.map((group) => (
          <div className="study-chart-group" key={group.key}>
            <h3>
              {group.label}
              {group.key === lead && <span>Leading window</span>}
            </h3>
            {group.rows.map((row) => (
              <div className="study-chart-row" key={row.label}>
                <span className="study-chart-label">
                  {row.label} <small>n {number(row.summary.n)}</small>
                </span>
                <svg
                  width="100%"
                  height="28"
                  role="img"
                  aria-label={
                    usableSummary(row.summary)
                      ? `${group.label}, ${row.label}: median ${logPercent(row.summary.median)}, 95% interval ${logPercent(row.summary.ci[0])} to ${logPercent(row.summary.ci[1])}.`
                      : `${group.label}, ${row.label}: no usable observations.`
                  }
                >
                  <line
                    x1={`${zero}%`}
                    x2={`${zero}%`}
                    y1="0"
                    y2="28"
                    className="zero-line"
                  />
                  {usableSummary(row.summary) && (
                    <g stroke={row.color} strokeWidth="2">
                      <line
                        x1={`${scale.position(row.summary.ci[0])}%`}
                        x2={`${scale.position(row.summary.ci[1])}%`}
                        y1="14"
                        y2="14"
                      />
                      {row.summary.ci.map((bound, index) => (
                        <line
                          key={index}
                          x1={`${scale.position(bound)}%`}
                          x2={`${scale.position(bound)}%`}
                          y1="9"
                          y2="19"
                        />
                      ))}
                      <circle
                        cx={`${scale.position(row.summary.median)}%`}
                        cy="14"
                        r="5"
                        fill={row.ordinary ? "var(--paper)" : row.color}
                      />
                    </g>
                  )}
                </svg>
                <span className="study-chart-value">
                  {usableSummary(row.summary)
                    ? logPercent(row.summary.median)
                    : "No data"}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="study-chart-axis" aria-hidden="true">
        <svg width="100%" height="28">
          {zero > 25 && (
            <text x="2%" y="18">
              {percent(scale.left)}
            </text>
          )}
          <text x={`${zero}%`} y="18" textAnchor="middle">
            0%
          </text>
          {zero < 75 && (
            <text x="98%" y="18" textAnchor="end">
              {percent(scale.right)}
            </text>
          )}
        </svg>
      </div>
      <figcaption>
        Dots show medians, lines show 95% bootstrap intervals. All windows use
        the same scale. These are associations, not evidence that unlocks cause
        the moves. <Attribution />
      </figcaption>
      <details className="chart-table study-results-table">
        <summary>Exact values and 95% intervals</summary>
        <div
          className="table-container"
          tabIndex={0}
          role="region"
          aria-label="Study results table"
        >
          <table className="responsive-table">
            <caption className="sr-only">Returns against SOL by window</caption>
            <thead>
              <tr>
                <th scope="col">Window</th>
                <th scope="col">Around unlocks</th>
                <th scope="col">Ordinary days</th>
                <th scope="col">Difference, same token</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.key}>
                  <th scope="row">{g.label}</th>
                  {g.rows.map((r) => (
                    <td key={r.label} data-label={r.label}>
                      {logPercent(r.summary.median)}
                      <small className="block muted">
                        {logPercent(r.summary.ci[0])} to{" "}
                        {logPercent(r.summary.ci[1])}, n {number(r.summary.n)}
                      </small>
                    </td>
                  ))}
                  <td data-label="Difference, same token">
                    {logPercent(g.gap.gap)}
                    <small className="block muted">
                      {logPercent(g.gap.ci[0])} to {logPercent(g.gap.ci[1])}
                      {isClear(g.gap) ? "" : ", not clear"}
                    </small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

const pctOf = (logReturn: number) =>
  Math.abs(Math.expm1(logReturn) * 100).toFixed(1);
const moved = (logReturn: number) =>
  logReturn < 0 ? `fell ${pctOf(logReturn)}%` : `rose ${pctOf(logReturn)}%`;
const aMove = (logReturn: number) =>
  `${withArticle(`${pctOf(logReturn)}%`)} ${logReturn < 0 ? "fall" : "rise"}`;
const relative = (logGap: number) =>
  `${pctOf(logGap)}% ${logGap < 0 ? "worse" : "better"}`;

function Answer({
  study,
  lead,
}: {
  study: StudyResult;
  lead: { key: WindowKey; clear: boolean };
}) {
  const summary = useSummary();
  const events = study.summary.events[lead.key];
  const placebo = study.summary.placebo[lead.key];
  const gap = study.summary.gap[lead.key];
  const days = study.events.map((e) => e.day);
  const first = Math.min(...days),
    last = Math.max(...days);
  const tokens = new Set(study.events.map((e) => e.mint)).size;
  const opening =
    lead.key === "full"
      ? `Across the ${number(study.params.preDays)} days before and ${number(study.params.postDays)} days after a cliff`
      : `In the ${windowLabel(lead.key, study.params)} a cliff`;
  return (
    <div className="study-answer">
      <p className="study-answer-lead">
        {!lead.clear && (
          <strong>No clear difference. </strong>
        )}
        {opening}, the median move across unlocks was{" "}
        <strong>{aMove(events.median)}</strong>{" "}
        against SOL (95% interval {logPercent(events.ci[0])} to{" "}
        {logPercent(events.ci[1])}). Over ordinary stretches of the same length,
        the same tokens {moved(placebo.median)}.{" "}
        {lead.clear
          ? `Compared event by event with ordinary stretches of the same token, the median difference is ${relative(gap.gap)}, and its 95% interval (${logPercent(gap.ci[0])} to ${logPercent(gap.ci[1])}) does not include zero.`
          : `Compared event by event with ordinary stretches of the same token, the median difference is ${relative(gap.gap)}, but its 95% interval (${logPercent(gap.ci[0])} to ${logPercent(gap.ci[1])}) includes zero, so the difference is not clear.`}
      </p>
      {lead.key !== "pre" &&
        usableSummary(study.summary.events.pre) &&
        usableSummary(study.summary.placebo.pre) &&
        usableGap(study.summary.gap.pre) && (
          <p className="study-sample">
            In the {windowLabel("pre", study.params)} a cliff, the median move
            across unlocks was {aMove(study.summary.events.pre.median)} against
            SOL, compared with{" "}
            {aMove(study.summary.placebo.pre.median)} on ordinary days:{" "}
            {isClear(study.summary.gap.pre)
              ? `${relative(study.summary.gap.pre.gap)} event by event within the same token, clear of zero.`
              : `no clear difference event by event within the same token (95% interval ${logPercent(study.summary.gap.pre.ci[0])} to ${logPercent(study.summary.gap.pre.ci[1])}).`}{" "}
            For large tokens,{" "}
            <a
              href="https://keyrock.com/from-locked-to-liquidity-what-16000-token-unlocks-teach-us/"
              target="_blank"
              rel="noreferrer"
            >
              Keyrock&rsquo;s study of 16,000 unlocks across 40 tokens
            </a>{" "}
            found prices often start falling about 30 days before an unlock.
          </p>
        )}
      <p className="study-sample">
        {number(study.events.length)} unlock events across {number(tokens)}{" "}
        tokens · {date(first)} to {date(last)} (UTC) · {number(placebo.n)}{" "}
        ordinary windows.{" "}
        <button
          className="text-button"
          onClick={() => {
            const method = document.getElementById("study-method");
            method?.scrollIntoView();
            method?.focus({ preventScroll: true });
          }}
        >
          How we compared them ↓
        </button>
      </p>
      <Attribution />
      <ShareImage card={studyShare(study, summary)} />
    </div>
  );
}

export default function Study() {
  const resource = useData<StudyResult>("study.json");
  if (resource.loading) return <Loading label="Loading the unlock study" />;
  if (resource.error)
    return <ErrorState error={resource.error} retry={resource.retry} />;
  if (!resource.data) return null;
  const study = resource.data;
  const params = study.params;
  const hasEvents =
    study.events.length > 0 &&
    WINDOW_KEYS.some((key) => hasObservations(study.summary.events[key]));
  const minTokens = params.minIntervalTokens ?? 10;
  // events with comparisons, but too few tokens for an honest interval
  const tooFewTokens = hasEvents && study.summary.tokens > 0 && study.summary.tokens < minTokens;
  const lead = leadingWindow(study);
  const skipped = Object.values(study.skipped).reduce((a, b) => a + b, 0);
  const exportEvents = (format: "csv" | "json") => {
    const events = study.events.map((event) => ({
      ...event,
      pre_percent: Math.expm1(event.pre) * 100,
      post_percent: Math.expm1(event.post) * 100,
      full_percent: Math.expm1(event.full) * 100,
      // each event minus the median of its own token's ordinary windows: the headline's inputs
      excess_pre: event.excess.pre,
      excess_post: event.excess.post,
      excess_full: event.excess.full,
      excess_pre_percent: Math.expm1(event.excess.pre) * 100,
      excess_post_percent: Math.expm1(event.excess.post) * 100,
      excess_full_percent: Math.expm1(event.excess.full) * 100,
    }));
    download(
      format === "json"
        ? JSON.stringify(events, null, 2)
        : csv(events, [
            "mint",
            "symbol",
            "day",
            "amount",
            "valueUsd",
            "daysOfVolume",
            "locks",
            "pre",
            "post",
            "full",
            "pre_percent",
            "post_percent",
            "full_percent",
            "excess_pre",
            "excess_post",
            "excess_full",
            "excess_pre_percent",
            "excess_post_percent",
            "excess_full_percent",
          ]),
      `overhang-study-events.${format}`,
      format === "json" ? "application/json" : "text/csv;charset=utf-8",
    );
  };
  return (
    <>
      <header className="page-intro study-intro">
        <p className="eyebrow">The unlock study</p>
        <h1>
          Do unlocks leave
          <br />a mark on price?
        </h1>
        <p className="lede">
          Past cliff releases, compared with ordinary days for the same tokens.
          Both measured against SOL.
        </p>
        <CopyLink />
      </header>
      {lead ? (
        <>
          <Answer study={study} lead={lead} />
          <Comparison study={study} lead={lead.key} />
        </>
      ) : (
        <div className="study-empty">
          <p className="eyebrow">The answer, so far</p>
          <Empty
            title={
              tooFewTokens
                ? "Too few tokens for a comparison yet."
                : hasEvents
                  ? "The comparison isn’t ready yet."
                  : "No usable events in this snapshot."
            }
          >
            <p>
              {tooFewTokens ? (
                `${number(study.events.length)} ${study.events.length === 1 ? "unlock" : "unlocks"} across ${number(study.summary.tokens)} ${study.summary.tokens === 1 ? "token" : "tokens"} can be compared with ordinary days. A 95% interval needs at least ${number(minTokens)} tokens, so we do not report a difference yet. The events are in the download below.`
              ) : hasEvents ? (
                "This snapshot includes eligible unlocks, but no usable ordinary-day comparison. We cannot report a comparison yet."
              ) : (
                <>
                  There is no result to report yet. The current run did not
                  produce enough complete, eligible price windows to compare
                  unlock days with ordinary days.
                </>
              )}
            </p>
            <p>
              The next snapshot can fill this page. An incomplete comparison
              does not tell us whether unlocks move prices.
            </p>
          </Empty>
        </div>
      )}
      <section className="section-spaced">
        <SectionHeading
          eyebrow="Does size matter?"
          title="Grouped by days of on-chain volume"
        />
        <div
          className="table-container"
          tabIndex={0}
          role="region"
          aria-label="Study results table"
        >
          <table className="bucket-table responsive-table">
            <caption className="sr-only">
              Whole-window difference from the same token's ordinary windows, by unlock size
            </caption>
            <thead>
              <tr>
                <th scope="col">Unlock size</th>
                <th scope="col">Events</th>
                <th scope="col">Median difference, same token</th>
                <th scope="col">95% interval</th>
              </tr>
            </thead>
            <tbody>
              {study.summary.bySize.map((bucket) => (
                <tr key={bucket.label}>
                  <th scope="row">{bucket.label}</th>
                  <td data-label="Events">{number(bucket.full.n)}</td>
                  <td data-label="Median difference, same token">
                    {bucket.full.n
                      ? logPercent(bucket.full.median)
                      : "No usable events"}
                  </td>
                  <td data-label="95% interval">
                    {!bucket.full.n
                      ? "Not available"
                      : validInterval(bucket.full.ci)
                        ? `${logPercent(bucket.full.ci[0])} to ${logPercent(bucket.full.ci[1])}`
                        : "Too few tokens for an interval"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Attribution />
      </section>
      <div
        className="study-method-layout section-spaced"
        id="study-method"
        tabIndex={-1}
      >
        <section className="prose">
          <p className="eyebrow">The method</p>
          <h2>Compare like with like.</h2>
          <p>
            We read past cliff releases from Streamflow and Jupiter Lock, then
            compare each token’s price movement with SOL over the same dates.
            Each event is then compared with ordinary windows from the same
            token, so a young token is never measured against an older one’s
            normal behaviour. Events whose token has no ordinary window are left
            out and counted below.
          </p>
          <dl className="method-params">
            <div>
              <dt>Observation window</dt>
              <dd>
                {number(params.preDays)} days before to{" "}
                {number(params.postDays)} days after the cliff
              </dd>
            </div>
            <div>
              <dt>Cliff threshold</dt>
              <dd>
                At least {percent(params.minCliffShare)} of its lock released at
                once
              </dd>
            </div>
            {params.minEventUsd != null && (
              <div>
                <dt>Minimum unlock value</dt>
                <dd>{money(params.minEventUsd)}</dd>
              </div>
            )}
            {params.minEventSupplyShare != null && (
              <div>
                <dt>Minimum supply share</dt>
                <dd>{percent(params.minEventSupplyShare)}</dd>
              </div>
            )}
            <div>
              <dt>Trading requirement</dt>
              <dd>
                At least {number(params.minTradedPreDays)} traded days before
                the event, with median daily on-chain volume of at least{" "}
                {money(params.minMedianPreVolumeUsd)}
              </dd>
            </div>
            <div>
              <dt>Spacing</dt>
              <dd>
                The first cliff of a token of at least{" "}
                {percent(params.minCliffShare)} of its lock and{" "}
                {percent(params.minEventSupplyShare ?? 0.01)} of supply;
                a later one within {number(params.minGapDays)} days is left out,
                even when the first cannot be measured, because its window would
                contain the first
              </dd>
            </div>
            <div>
              <dt>Ordinary days</dt>
              <dd>
                Up to {number(params.placeboPerToken)} comparison windows per
                token, each at least {number(params.minGapDays)} days from any
                known cliff of at least {percent(params.minCliffShare)} of its
                lock that releases{" "}
                {percent(params.minEventSupplyShare ?? 0.01)} of supply or more,
                including cliffs too recent to measure
              </dd>
            </div>
            <div>
              <dt>Uncertainty</dt>
              <dd>
                95% bootstrap intervals from {number(params.bootstrapSamples)}{" "}
                resamples of whole tokens; none below{" "}
                {number(params.minIntervalTokens ?? 10)} tokens
              </dd>
            </div>
          </dl>
          <p>
            Returns are log returns against SOL, converted for display with
            exp(return) minus one. The full window runs from the start of the
            pre-event period to the end of the post-event period. The
            difference is each event’s return minus the median return of its
            own token’s ordinary windows; we report the median of those
            differences. The interval resamples tokens, then each token’s
            ordinary windows and events, so a baseline estimated from few
            windows widens it, and events that share a token count as related.
          </p>
          <p>
            The lead is always the window after the cliff, fixed before
            looking at any result; the window before is reported beside it.
            The lead is called clear only when its 95% interval for the
            difference excludes zero. Only if the after window has no usable
            result do we fall back to before, then the whole window.
          </p>
          <p>
            Most Solana pool history available through the Coingecko API starts
            in 2026, so older unlocks rarely qualify.
          </p>
          <Attribution />
        </section>
        <aside className="study-audit">
          <p className="eyebrow">What didn’t make the sample</p>
          <h2>{number(skipped)} skipped</h2>
          <p>
            From {number(study.candidates)} candidate events. These exclusions
            are part of the result.
          </p>
          <dl>
            {Object.entries(study.skipped).map(([reason, count]) => (
              <div key={reason}>
                <dt>{skipLabels[reason] ?? reason.replaceAll("_", " ")}</dt>
                <dd>{number(count)}</dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
      <section className="prose section-spaced">
        <h2>What this can’t tell you</h2>
        <p>
          An unlock is permission to move tokens, not proof that anyone sold.
          Market conditions, other token news and thin trading can all move
          prices. Historical data coverage and selection rules limit which
          tokens enter the sample. Bootstrap intervals describe uncertainty in
          this sample, not the range of future returns.
        </p>
        <p>Not financial advice.</p>
      </section>
      <section className="download-section">
        <div>
          <p className="eyebrow">Inspect the evidence</p>
          <h2>Take the data with you.</h2>
          <p>
            {number(study.events.length)} event rows · Built{" "}
            {timestamp(Date.parse(study.generatedAt) / 1000)}
          </p>
          <Attribution />
        </div>
        <div className="button-group">
          <button
            className="button secondary"
            onClick={() => exportEvents("csv")}
          >
            Events CSV <span aria-hidden="true">↓</span>
          </button>
          <button
            className="button secondary"
            onClick={() => exportEvents("json")}
          >
            Events JSON <span aria-hidden="true">↓</span>
          </button>
        </div>
      </section>
    </>
  );
}
