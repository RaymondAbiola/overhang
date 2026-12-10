import type { StudyResult } from "@overhang/core";
import { useData } from "./data";
import {
  Attribution,
  Empty,
  ErrorState,
  Loading,
  SectionHeading,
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
} from "./lib";

const skipLabels: Record<string, string> = {
  no_market: "No usable market data",
  excluded: "Excluded token category",
  missing_prices: "Incomplete price history",
  thin_trading: "Too few days of meaningful trading",
  too_small: "Unlock below the minimum dollar value",
  under_1pct_of_supply: "Unlock below the minimum share of supply",
  overlaps_earlier_event: "Too close to an earlier event",
  cliff_before_solana_mainnet: "Cliff dated before Solana mainnet (a data error)",
  history_error: "Price history request failed",
};

type WindowKey = "pre" | "post" | "full";

const windowLabel = (key: WindowKey, params: StudyResult["params"]) =>
  key === "pre"
    ? `${params.preDays ?? 30} days before`
    : key === "post"
      ? `${params.postDays ?? 14} days after`
      : "Whole window";

const finite = (v: number | null | undefined): v is number =>
  v != null && Number.isFinite(v);

function Comparison({ study }: { study: StudyResult }) {
  const keys: WindowKey[] = ["pre", "post", "full"];
  const groups = keys.map((key) => ({
    key,
    label: windowLabel(key, study.params),
    rows: [
      { label: "Around unlocks", summary: study.summary.events[key], color: "#1f5b47" },
      { label: "Ordinary days", summary: study.summary.placebo[key], color: "#8c8579" },
    ],
    gap: study.summary.gap[key],
  }));
  const values = groups
    .flatMap((g) => g.rows.flatMap((r) => [...r.summary.ci, r.summary.median]))
    .filter(finite)
    .map((v) => Math.expm1(v));
  const min = Math.min(0, ...values),
    max = Math.max(0, ...values);
  const padding = Math.max((max - min) * 0.1, 0.01);
  const left = min - padding,
    right = max + padding;
  const x = (value: number) => 220 + ((Math.expm1(value) - left) / (right - left)) * 620;
  const rowY = (g: number, r: number) => 40 + g * 120 + r * 40;
  const height = 40 + groups.length * 120 + 20;
  return (
    <figure className="study-comparison">
      <p className="eyebrow">Median return relative to SOL, by window</p>
      <svg
        viewBox={`0 0 940 ${height}`}
        role="img"
        aria-label="Median token returns against SOL around unlocks and on ordinary days, for the 30 days before, the 14 days after and the whole window, with 95 percent bootstrap intervals. Exact values are in the table below."
      >
        <line x1={x(0)} x2={x(0)} y1="10" y2={height - 30} className="zero-line" />
        <text x={x(0)} y={height - 8} textAnchor="middle">
          0%
        </text>
        {groups.map((group, gi) => (
          <g key={group.key}>
            <text x="0" y={rowY(gi, 0) - 18} className="chart-group-label">
              {group.label}
            </text>
            {group.rows.map((row, ri) => (
              <g key={row.label}>
                <text x="0" y={rowY(gi, ri) + 4}>
                  {row.label}
                </text>
                {row.summary.n > 0 && finite(row.summary.median) && row.summary.ci.every(finite) ? (
                  <>
                    <line
                      x1={x(row.summary.ci[0])}
                      x2={x(row.summary.ci[1])}
                      y1={rowY(gi, ri)}
                      y2={rowY(gi, ri)}
                      stroke={row.color}
                      strokeWidth="5"
                    />
                    <circle cx={x(row.summary.median)} cy={rowY(gi, ri)} r="7" fill={row.color} />
                    <text x="930" y={rowY(gi, ri) + 4} textAnchor="end">
                      {logPercent(row.summary.median)}
                    </text>
                  </>
                ) : (
                  <text x="220" y={rowY(gi, ri) + 4}>
                    No usable observations
                  </text>
                )}
              </g>
            ))}
          </g>
        ))}
      </svg>
      <figcaption>
        Dots show medians, lines show 95% bootstrap intervals. These are associations, not evidence that
        unlocks cause the moves. <Attribution />
      </figcaption>
      <div className="table-container" tabIndex={0} role="region" aria-label="Study results table">
        <table>
          <caption className="sr-only">Returns against SOL by window</caption>
          <thead>
            <tr>
              <th scope="col">Window</th>
              <th scope="col">Around unlocks</th>
              <th scope="col">Ordinary days</th>
              <th scope="col">Difference</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.key}>
                <th scope="row">{g.label}</th>
                {g.rows.map((r) => (
                  <td key={r.label}>
                    {logPercent(r.summary.median)}
                    <small className="block muted">
                      {logPercent(r.summary.ci[0])} to {logPercent(r.summary.ci[1])}, n {number(r.summary.n)}
                    </small>
                  </td>
                ))}
                <td>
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
    </figure>
  );
}

function isClear(gap: { gap: number; ci: [number, number] }): boolean {
  return gap.ci.every(finite) && (gap.ci[0] > 0 || gap.ci[1] < 0);
}

const pctOf = (logReturn: number) => Math.abs(Math.expm1(logReturn) * 100).toFixed(1);
const moved = (logReturn: number) => (logReturn < 0 ? `fell ${pctOf(logReturn)}%` : `rose ${pctOf(logReturn)}%`);
const aMove = (logReturn: number) => (logReturn < 0 ? `a ${pctOf(logReturn)}% fall` : `a ${pctOf(logReturn)}% rise`);
const relative = (logGap: number) => `${pctOf(logGap)}% ${logGap < 0 ? "worse" : "better"}`;

function Answer({ study }: { study: StudyResult }) {
  const { events, placebo, gap } = study.summary;
  const days = study.events.map((e) => e.day);
  const first = Math.min(...days),
    last = Math.max(...days);
  const tokens = new Set(study.events.map((e) => e.mint)).size;
  const post = windowLabel("post", study.params);
  const pre = windowLabel("pre", study.params);
  return (
    <div className="study-answer">
      <p>
        In the {post.replace(" after", "")} after a cliff, the median token <strong>{moved(events.post.median)}</strong>{" "}
        against SOL (95% interval {logPercent(events.post.ci[0])} to {logPercent(events.post.ci[1])}). Over ordinary
        stretches of the same length, the same tokens {moved(placebo.post.median)}.{" "}
        {isClear(gap.post)
          ? `That is ${relative(gap.post.gap)} than ordinary stretches, and the 95% interval for the difference (${logPercent(gap.post.ci[0])} to ${logPercent(gap.post.ci[1])}) does not include zero.`
          : `The difference, ${relative(gap.post.gap)}, is not clear: its 95% interval (${logPercent(gap.post.ci[0])} to ${logPercent(gap.post.ci[1])}) includes zero.`}
      </p>
      <p>
        In the {pre.replace(" before", "")} before a cliff, the median token {moved(events.pre.median)} against SOL,
        compared with {aMove(placebo.pre.median)} on ordinary days.{" "}
        {isClear(gap.pre)
          ? `That difference, ${relative(gap.pre.gap)}, is clear of zero.`
          : `That difference is not clear (95% interval ${logPercent(gap.pre.ci[0])} to ${logPercent(gap.pre.ci[1])}).`}{" "}
        For large tokens,{" "}
        <a href="https://keyrock.com/from-locked-to-liquidity-what-16000-token-unlocks-teach-us/" target="_blank" rel="noreferrer">
          Keyrock&rsquo;s study of 16,000 unlocks across 40 tokens
        </a>{" "}
        found prices often start falling about 30 days before an unlock.
      </p>
      <p className="muted">
        {number(study.events.length)} unlock events across {number(tokens)} tokens, from {date(first)} to {date(last)}{" "}
        (UTC), compared with {number(placebo.full.n)} ordinary windows. Most Solana pool history available through
        the Coingecko API starts in 2026, so older unlocks rarely qualify. This shows what happened, not that unlocks
        caused it. <Attribution />
      </p>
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
  const hasEvents =
    study.events.length > 0 &&
    study.summary.events.full.n > 0 &&
    study.summary.events.full.median != null &&
    Number.isFinite(study.summary.events.full.median);
  const hasResults =
    hasEvents &&
    study.summary.placebo.full.n > 0 &&
    study.summary.placebo.full.median != null &&
    Number.isFinite(study.summary.placebo.full.median);
  const params = study.params;
  const skipped = Object.values(study.skipped).reduce((a, b) => a + b, 0);
  const exportEvents = (format: "csv" | "json") => {
    const events = study.events.map((event) => ({
      ...event,
      pre_percent: Math.expm1(event.pre) * 100,
      post_percent: Math.expm1(event.post) * 100,
      full_percent: Math.expm1(event.full) * 100,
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
          ]),
      `overhang-study-events.${format}`,
      format === "json" ? "application/json" : "text/csv;charset=utf-8",
    );
  };
  return (
    <>
      <header className="page-intro">
        <p className="eyebrow">The unlock study</p>
        <h1>
          Do unlocks leave
          <br />a mark on price?
        </h1>
        <p className="lede">
          Past cliff releases, compared with ordinary days for the same tokens.
          Both measured against SOL.
        </p>
      </header>
      {hasResults ? (
        <>
          <Answer study={study} />
          <Comparison study={study} />
        </>
      ) : (
        <div className="study-empty">
          <p className="eyebrow">The answer, so far</p>
          <Empty
            title={
              hasEvents
                ? "The comparison isn’t ready yet."
                : "No usable events in this snapshot."
            }
          >
            <p>
              {hasEvents ? (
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
          title="Grouped by days of volume"
        />
        <div
          className="table-container"
          tabIndex={0}
          role="region"
          aria-label="Study results table"
        >
          <table className="bucket-table responsive-table">
            <caption className="sr-only">
              Full-window results by unlock size
            </caption>
            <thead>
              <tr>
                <th scope="col">Unlock size</th>
                <th scope="col">Events</th>
                <th scope="col">Median return vs SOL</th>
                <th scope="col">95% interval</th>
              </tr>
            </thead>
            <tbody>
              {study.summary.bySize.map((bucket) => (
                <tr key={bucket.label}>
                  <th scope="row">{bucket.label}</th>
                  <td data-label="Events">{number(bucket.full.n)}</td>
                  <td data-label="Median return vs SOL">
                    {bucket.full.n
                      ? logPercent(bucket.full.median)
                      : "No usable events"}
                  </td>
                  <td data-label="95% interval">
                    {bucket.full.n
                      ? `${logPercent(bucket.full.ci[0])} to ${logPercent(bucket.full.ci[1])}`
                      : "Not available"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Attribution />
      </section>
      <div className="study-method-layout section-spaced">
        <section className="prose">
          <p className="eyebrow">The method</p>
          <h2>Compare like with like.</h2>
          <p>
            We read past cliff releases from Streamflow and Jupiter Lock, then
            compare each token’s price movement with SOL over the same dates. We
            compare those windows with ordinary days drawn from the same tokens.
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
                the event, with median daily volume of at least{" "}
                {money(params.minMedianPreVolumeUsd)}
              </dd>
            </div>
            <div>
              <dt>Spacing</dt>
              <dd>
                Keep the first eligible event, with at least{" "}
                {number(params.minGapDays)} days between events for the same
                token
              </dd>
            </div>
            <div>
              <dt>Ordinary days</dt>
              <dd>
                Up to {number(params.placeboPerToken)} comparison windows per
                token, each at least {number(params.minGapDays)} days from any
                cliff releasing {percent(params.minEventSupplyShare ?? 0.01)} of
                supply or more
              </dd>
            </div>
            <div>
              <dt>Uncertainty</dt>
              <dd>
                95% bootstrap intervals from {number(params.bootstrapSamples)}{" "}
                resamples
              </dd>
            </div>
          </dl>
          <p>
            Returns are log returns against SOL, converted for display with
            exp(return) minus one. The full window runs from the start of the
            pre-event period to the end of the post-event period. The gap
            interval measures the difference between median log returns,
            expressed as a relative return.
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
