import { PRESSURE_THRESHOLDS, liquidityShare, ratio } from "./lib";
import { metricPressure } from "./pressure-data";
import type { PressureMetric } from "./pressure-data";
import { PressureBadge } from "./components";

export function PressureKey() {
  return (
    <div className="pressure-key" role="note" aria-label="Pressure thresholds">
      <span>
        <PressureBadge pressure="heavy" /> 5+ days of on-chain volume or 50%+ of
        liquidity.
      </span>
      <span>
        <PressureBadge pressure="notable" /> 1+ day of on-chain volume or 10%+ of
        liquidity.
      </span>
    </div>
  );
}

export default function PressureIndicator({
  value,
  metric,
}: {
  value: number | null;
  metric: PressureMetric;
}) {
  const level = metricPressure(value, metric);
  const thresholds = PRESSURE_THRESHOLDS[metric];
  const marker = (thresholds.notable / thresholds.heavy) * 100;
  const fill =
    level == null
      ? 0
      : Math.min(100, Math.max(0, (value! / thresholds.heavy) * 100));
  const label = (threshold: number) =>
    metric === "volume"
      ? `${ratio(threshold)} ${threshold === 1 ? "day" : "days"}`
      : liquidityShare(threshold);
  return (
    <span className={`pressure-indicator ${level ?? "unknown"}`}>
      <span className="pressure-indicator-value">
        <span>
          {metric === "volume" ? ratio(value) : liquidityShare(value)}
          {metric === "volume" && level != null && (
            <small className="cell-unit"> days</small>
          )}
        </span>
        <small className="metric-level">
          {level ? level[0]!.toUpperCase() + level.slice(1) : "Unrated"}
        </small>
      </span>
      {level != null && (
        <>
          <span className="pressure-rail" aria-hidden="true">
            <span style={{ width: `${fill}%` }} />
            <i style={{ left: `${marker}%` }} />
            <i className="heavy-marker" />
          </span>
          <span className="pressure-rail-labels" aria-hidden="true">
            <span style={{ left: `${marker}%` }}>
              {label(thresholds.notable)}
            </span>
            <span>{label(thresholds.heavy)}</span>
          </span>
        </>
      )}
      <span className="sr-only">
        Notable at {label(thresholds.notable)}, heavy at{" "}
        {label(thresholds.heavy)}.
      </span>
    </span>
  );
}
