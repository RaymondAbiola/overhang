import { useId, useMemo, useRef, useState } from "react";
import type { Pressure, TokenRow } from "@overhang/core";
import {
  Attribution,
  Empty,
  ErrorState,
  Loading,
  SectionHeading,
  TokenIdentity,
} from "./components";
import { DAY, date, money, number } from "./lib";
import { dailyReleases, largestReleaseDays } from "./timeline-data";

const isoDate = (day: number) =>
  new Date(day * DAY * 1000).toISOString().slice(0, 10);

export default function ReleaseTimeline({
  tokens,
  start,
  horizon,
  pressure,
  loading,
  error,
  retry,
}: {
  tokens: TokenRow[];
  start: number;
  horizon: 7 | 30 | 90;
  pressure: Pressure | "all";
  loading: boolean;
  error: Error | null;
  retry: () => void;
}) {
  const days = useMemo(
    () => dailyReleases(tokens, start, horizon, pressure),
    [tokens, start, horizon, pressure],
  );
  const peaks = largestReleaseDays(days);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const selected =
    days.find((day) => day.day === selectedDay) ?? peaks[0] ?? days[0]!;
  const panel = useRef<HTMLDivElement>(null);
  const headingId = useId(),
    patternId = useId();
  const chooseDay = (day: number) => {
    setSelectedDay(day);
    setShowAll(false);
  };
  const max = Math.max(...days.map((day) => day.usd), 1);
  const step = 96 / days.length;
  const selectedIndex = selected.day - start;
  return (
    <section className="daily-timeline" aria-label="Daily release timeline">
      <SectionHeading eyebrow="The daily view" title="When supply arrives">
        <span className="quiet-label">
          {date(start)} to {date(start + horizon - 1)} UTC ·{" "}
          {pressure === "all"
            ? "All pressure"
            : `${pressure[0]!.toUpperCase()}${pressure.slice(1)} pressure`}
        </span>
      </SectionHeading>
      {loading ? (
        <Loading label="Loading the daily release timeline" />
      ) : error ? (
        <ErrorState error={error} retry={retry} />
      ) : (
        <>
          <div className="daily-timeline-layout">
            <figure className="daily-timeline-figure">
              <div className="chart-legend">
                <span>
                  <i className="legend-cliff" /> Cliff release
                </span>
                <span>
                  <i className="daily-legend-gradual" /> Gradual release
                </span>
                <span className="legend-unit">USD, snapshot price</span>
              </div>
              {peaks.length ? (
                <>
                  <div
                    className="daily-largest-dates"
                    role="group"
                    aria-label="Largest release dates"
                  >
                    <span>Largest dates</span>
                    {peaks.map((day, index) => (
                      <button
                        key={day.day}
                        aria-pressed={selected.day === day.day}
                        onClick={() => chooseDay(day.day)}
                      >
                        <span className="daily-peak-number">{index + 1}</span>{" "}
                        {date(day.day, { year: undefined })}{" "}
                        <strong>{money(day.usd)}</strong>
                      </button>
                    ))}
                  </div>
                  <div className="release-plot daily-timeline-plot">
                    <div className="daily-y-axis" aria-hidden="true">
                      <span>{money(max)}</span>
                      <span>{money(max / 2)}</span>
                      <span>$0</span>
                    </div>
                    <svg
                      width="100%"
                      height="152"
                      role="img"
                      aria-label={`Daily cliff and gradual release values for the selected ${horizon} UTC dates. Numbered bars match the largest-date buttons. Select a date for its tokens, or use the table below.`}
                      onPointerDown={(event) => {
                        const box = event.currentTarget.getBoundingClientRect();
                        const index = Math.max(
                          0,
                          Math.min(
                            days.length - 1,
                            Math.floor(
                              (((event.clientX - box.left) / box.width) * 100 -
                                2) /
                                step,
                            ),
                          ),
                        );
                        chooseDay(days[index]!.day);
                      }}
                    >
                      <defs>
                        <pattern
                          id={patternId}
                          width="6"
                          height="6"
                          patternUnits="userSpaceOnUse"
                        >
                          <rect width="6" height="6" fill="#c9b79c" />
                          <path
                            d="M-1 1 1-1 M0 6 6 0 M5 7 7 5"
                            stroke="#8c7960"
                            strokeWidth="0.8"
                          />
                        </pattern>
                      </defs>
                      {[0, 0.5, 1].map((fraction) => (
                        <line
                          key={fraction}
                          x1="2%"
                          x2="98%"
                          y1={140 - fraction * 128}
                          y2={140 - fraction * 128}
                          className="chart-grid"
                        />
                      ))}
                      <rect
                        x={`${2 + selectedIndex * step}%`}
                        y="4"
                        width={`${step}%`}
                        height="136"
                        fill="#e7e1d5"
                      />
                      {days.map((day, index) => (
                        <g key={day.day}>
                          <rect
                            x={`${2 + (index + 0.12) * step}%`}
                            width={`${step * 0.76}%`}
                            y={140 - (day.gradualUsd / max) * 128}
                            height={(day.gradualUsd / max) * 128}
                            fill={`url(#${patternId})`}
                          />
                          <rect
                            x={`${2 + (index + 0.12) * step}%`}
                            width={`${step * 0.76}%`}
                            y={140 - (day.usd / max) * 128}
                            height={(day.cliffUsd / max) * 128}
                            fill="#a8321e"
                          />
                        </g>
                      ))}
                      {peaks.map((day, index) => (
                        <text
                          key={day.day}
                          x={`${2 + (day.day - start + 0.5) * step}%`}
                          y={Math.max(
                            10 + index * 14,
                            140 - (day.usd / max) * 128 - 5,
                          )}
                          textAnchor="middle"
                          className="daily-peak-label"
                        >
                          {index + 1}
                        </text>
                      ))}
                    </svg>
                    <div className="release-x-axis" aria-hidden="true">
                      <span>{date(start, { year: undefined })}</span>
                      <span>
                        {date(start + Math.floor(horizon / 2), {
                          year: undefined,
                        })}
                      </span>
                      <span>
                        {date(start + horizon - 1, { year: undefined })}
                      </span>
                    </div>
                  </div>
                  <p className="daily-timeline-help">
                    Tap a bar or choose a date to see its tokens.
                  </p>
                </>
              ) : (
                <Empty title="No releases in this date window for this filter">
                  <p>Try another pressure level or a longer window.</p>
                </Empty>
              )}
              <div className="daily-date-controls">
                <button
                  className="button secondary"
                  aria-label="Previous release date"
                  disabled={selectedIndex === 0}
                  onClick={() => chooseDay(selected.day - 1)}
                >
                  ← Previous
                </button>
                <label>
                  Release date
                  <input
                    type="date"
                    value={isoDate(selected.day)}
                    min={isoDate(start)}
                    max={isoDate(start + horizon - 1)}
                    onChange={(event) => {
                      const day = Date.parse(event.target.value) / (DAY * 1000);
                      if (
                        Number.isInteger(day) &&
                        day >= start &&
                        day < start + horizon
                      )
                        chooseDay(day);
                    }}
                  />
                </label>
                <button
                  className="button secondary"
                  aria-label="Next release date"
                  disabled={selectedIndex === horizon - 1}
                  onClick={() => chooseDay(selected.day + 1)}
                >
                  Next →
                </button>
              </div>
              <figcaption>
                Reliable, unflagged tokens only. The first day includes only
                releases after the snapshot. UTC date buckets end at midnight;
                rolling totals can include part of the next date.{" "}
                <Attribution />
              </figcaption>
            </figure>
            <div
              className="daily-selected-date"
              ref={panel}
              tabIndex={-1}
              role="region"
              aria-labelledby={headingId}
            >
              <div
                className="daily-date-summary"
                role="status"
                aria-live="polite"
                aria-atomic="true"
              >
                <h3 id={headingId}>
                  <time dateTime={isoDate(selected.day)}>
                    {date(selected.day)}
                  </time>{" "}
                  <span className="quiet-label">UTC</span>
                </h3>
                <p>
                  <strong>{money(selected.usd)}</strong> at the snapshot price
                </p>
                <dl>
                  <div>
                    <dt>Cliff</dt>
                    <dd>{money(selected.cliffUsd)}</dd>
                  </div>
                  <div>
                    <dt>Gradual</dt>
                    <dd>{money(selected.gradualUsd)}</dd>
                  </div>
                  <div>
                    <dt>Tokens</dt>
                    <dd>{number(selected.tokens.length)}</dd>
                  </div>
                </dl>
              </div>
              {selected.tokens.length ? (
                <>
                  <ul className="daily-token-list">
                    {selected.tokens
                      .slice(0, showAll ? selected.tokens.length : 3)
                      .map((entry) => (
                        <li key={entry.token.mint}>
                          <div className="daily-token-heading">
                            <TokenIdentity token={entry.token} />
                            <strong>{money(entry.usd)}</strong>
                          </div>
                          <p>
                            Cliff {money(entry.cliffUsd)} · Gradual{" "}
                            {money(entry.gradualUsd)}
                          </p>
                        </li>
                      ))}
                  </ul>
                  {selected.tokens.length > 3 && (
                    <button
                      className="text-button"
                      aria-expanded={showAll}
                      onClick={() => setShowAll((value) => !value)}
                    >
                      {showAll
                        ? "Show fewer tokens"
                        : `Show all ${number(selected.tokens.length)} tokens on this date`}
                    </button>
                  )}
                </>
              ) : (
                <p className="daily-date-empty">
                  No releases match this date and filter.
                </p>
              )}
              <Attribution />
            </div>
          </div>
          <details className="chart-table daily-timeline-table">
            <summary>Read daily releases as a table</summary>
            <div
              className="table-container"
              tabIndex={0}
              role="region"
              aria-label="Daily release values"
            >
              <table className="responsive-table">
                <caption>
                  Daily USD values at snapshot prices. Select a date to inspect
                  its tokens. All dates are UTC.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Cliff</th>
                    <th scope="col">Gradual</th>
                    <th scope="col">Total</th>
                    <th scope="col">Tokens</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map((day) => (
                    <tr key={day.day}>
                      <th scope="row">
                        <button
                          className="text-button"
                          aria-pressed={selected.day === day.day}
                          aria-label={`Select ${date(day.day)} UTC`}
                          onClick={() => {
                            chooseDay(day.day);
                            panel.current?.focus({ preventScroll: true });
                            panel.current?.scrollIntoView({ block: "start" });
                          }}
                        >
                          {date(day.day)}
                        </button>
                      </th>
                      <td data-label="Cliff">{money(day.cliffUsd)}</td>
                      <td data-label="Gradual">{money(day.gradualUsd)}</td>
                      <td data-label="Total">{money(day.usd)}</td>
                      <td data-label="Tokens">{number(day.tokens.length)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Attribution />
          </details>
        </>
      )}
    </section>
  );
}
