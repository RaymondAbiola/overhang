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
};

function Comparison({ study }: { study: StudyResult }) {
  const rows = [
    {
      label: "Around unlocks",
      summary: study.summary.events.full,
      color: "#1f5b47",
    },
    {
      label: "Ordinary days",
      summary: study.summary.placebo.full,
      color: "#8c8579",
    },
  ];
  const values = rows
    .flatMap((row) => [...row.summary.ci, row.summary.median])
    .filter((v): v is number => v != null && Number.isFinite(v))
    .map((v) => Math.expm1(v));
  const min = Math.min(0, ...values),
    max = Math.max(0, ...values);
  const padding = Math.max((max - min) * 0.15, 0.01);
  const left = min - padding,
    right = max + padding;
  const x = (value: number) =>
    220 + ((Math.expm1(value) - left) / (right - left)) * 620;
  return (
    <figure className="study-comparison">
      <p className="eyebrow">Median return relative to SOL · full window</p>
      <svg
        viewBox="0 0 940 210"
        role="img"
        aria-label="Median token returns around unlocks and on ordinary days, with 95 percent bootstrap intervals. Exact values are in the table below."
      >
        <line x1={x(0)} x2={x(0)} y1="15" y2="155" className="zero-line" />
        <text x={x(0)} y="185" textAnchor="middle">
          0%
        </text>
        {rows.map((row, i) => (
          <g key={row.label}>
            <text x="0" y={54 + i * 70}>
              {row.label}
            </text>
            {row.summary.n > 0 &&
            row.summary.median != null &&
            row.summary.ci.every(
              (value) => value != null && Number.isFinite(value),
            ) ? (
              <>
                <line
                  x1={x(row.summary.ci[0])}
                  x2={x(row.summary.ci[1])}
                  y1={50 + i * 70}
                  y2={50 + i * 70}
                  stroke={row.color}
                  strokeWidth="5"
                />
                <circle
                  cx={x(row.summary.median)}
                  cy={50 + i * 70}
                  r="7"
                  fill={row.color}
                />
                <text x="930" y={54 + i * 70} textAnchor="end">
                  {logPercent(row.summary.median)}
                </text>
              </>
            ) : (
              <text x="220" y={54 + i * 70}>
                No usable observations
              </text>
            )}
          </g>
        ))}
      </svg>
      <figcaption>
        Dots show medians. Lines show 95% bootstrap intervals. These are
        associations, not evidence of causation. <Attribution />
      </figcaption>
      <div
        className="table-container"
        tabIndex={0}
        role="region"
        aria-label="Study results table"
      >
        <table>
          <caption className="sr-only">Full-window return comparison</caption>
          <thead>
            <tr>
              <th scope="col">Window</th>
              <th scope="col">Observations</th>
              <th scope="col">Median</th>
              <th scope="col">95% interval</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td>{number(row.summary.n)}</td>
                <td>{logPercent(row.summary.median)}</td>
                <td>
                  {logPercent(row.summary.ci[0])} to{" "}
                  {logPercent(row.summary.ci[1])}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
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
  const gap = study.summary.gap.full;
  const clear =
    gap.ci.every((v) => v != null && Number.isFinite(v)) &&
    (gap.ci[0] > 0 || gap.ci[1] < 0);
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
        <Attribution />
      </header>
      {hasResults ? (
        <>
          <div className="study-answer">
            <p>
              Around unlocks, the median full-window return relative to SOL was{" "}
              <strong>{logPercent(study.summary.events.full.median)}</strong>{" "}
              (95% interval: {logPercent(study.summary.events.full.ci[0])} to{" "}
              {logPercent(study.summary.events.full.ci[1])}), compared with{" "}
              <strong>{logPercent(study.summary.placebo.full.median)}</strong>{" "}
              on ordinary days (95% interval:{" "}
              {logPercent(study.summary.placebo.full.ci[0])} to{" "}
              {logPercent(study.summary.placebo.full.ci[1])}).
            </p>
            <p>
              {clear
                ? "The observed difference is distinguishable from zero in this sample. It does not establish that unlocks caused the price move."
                : "The difference is not clear: the 95% interval for the gap includes zero, or is unavailable."}{" "}
              The relative-return gap interval is {logPercent(gap.ci[0])} to{" "}
              {logPercent(gap.ci[1])}.
            </p>
            <Attribution />
          </div>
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
                token, away from unlock windows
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
