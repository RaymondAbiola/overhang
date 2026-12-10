import { createContext, useContext, useId, useState } from "react";
import type { ReactNode } from "react";
import type { Flag, Pressure, SnapshotSummary, TokenRow } from "@overhang/core";
import { flagText, tokenHref } from "./lib";
import { ViewLink } from "./ViewLink";

export const SummaryContext = createContext<SnapshotSummary | null>(null);
export function useSummary() {
  const value = useContext(SummaryContext);
  if (!value) throw new Error("A snapshot summary is required.");
  return value;
}

export function Attribution() {
  const summary = useContext(SummaryContext);
  return summary ? (
    <a
      className="attribution"
      href={summary.attribution.url}
      target="_blank"
      rel="noreferrer"
    >
      Powered by Coingecko API <span aria-hidden="true">↗</span>
    </a>
  ) : null;
}

export function Arrow({ diagonal = false }: { diagonal?: boolean }) {
  return <span aria-hidden="true">{diagonal ? "↗" : "→"}</span>;
}

export function Tip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  return (
    <span
      className={`tip ${open ? "tip-open" : ""} ${dismissed ? "tip-dismissed" : ""}`}
      onMouseEnter={() => setDismissed(false)}
    >
      <button
        type="button"
        className="tip-trigger"
        aria-describedby={id}
        aria-expanded={open}
        onFocus={() => setDismissed(false)}
        onClick={() => {
          setDismissed(false);
          setOpen(!open);
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            setDismissed(true);
          }
        }}
      >
        {children}
        <span className="info-mark" aria-hidden="true">
          i
        </span>
      </button>
      <span className="tip-content" role="tooltip" id={id}>
        {label}
      </span>
    </span>
  );
}

export function Value({
  token,
  children,
}: {
  token: Pick<TokenRow, "flags">;
  children: ReactNode;
}) {
  return token.flags.length ? (
    <Tip label={token.flags.map((flag) => flagText[flag] ?? flag).join(" ")}>
      {children}
    </Tip>
  ) : (
    <>{children}</>
  );
}

export function PressureBadge({ pressure }: { pressure: Pressure | null }) {
  return (
    <span className={`pressure ${pressure ?? "unknown"}`}>
      <span aria-hidden="true" />
      {pressure ? pressure[0]?.toUpperCase() + pressure.slice(1) : "Unrated"}
    </span>
  );
}

export function TokenAvatar({
  token,
}: {
  token: Pick<TokenRow, "symbol" | "imageUrl">;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return (
    <span className="avatar" aria-hidden="true">
      {token.symbol.slice(0, 2).toUpperCase() || "?"}
      {token.imageUrl && !failed ? (
        <img
          className={loaded ? "image-ready" : ""}
          loading="lazy"
          src={token.imageUrl}
          alt=""
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      ) : null}
    </span>
  );
}

export function TokenIdentity({
  token,
}: {
  token: Pick<TokenRow, "mint" | "symbol" | "name" | "imageUrl">;
}) {
  return (
    <ViewLink className="token-identity" href={tokenHref(token.mint)}>
      <TokenAvatar token={token} />
      <span>
        <strong title={token.name}>{token.name}</strong>
        <small title={token.symbol}>{token.symbol}</small>
      </span>
    </ViewLink>
  );
}

export function Flags({ flags }: { flags: Flag[] }) {
  if (!flags.length) return null;
  return (
    <aside className="notice warning">
      <strong>Read these figures with care.</strong>
      <p>This token is excluded from rankings and dollar charts.</p>
      <ul>
        {flags.map((flag) => (
          <li key={flag}>{flagText[flag] ?? flag}</li>
        ))}
      </ul>
    </aside>
  );
}

export function Empty({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-symbol" aria-hidden="true">
        ∅
      </span>
      <h3>{title}</h3>
      {children && <div className="muted">{children}</div>}
    </div>
  );
}

export function Loading({ label = "Loading snapshot" }: { label?: string }) {
  return (
    <div className="loading" role="status" aria-label={label}>
      <span className="sr-only">{label}</span>
      {[1, 2, 3, 4].map((i) => (
        <div className="skeleton" key={i} />
      ))}
    </div>
  );
}

export function ErrorState({
  error,
  retry,
}: {
  error: Error;
  retry: () => void;
}) {
  return (
    <div className="notice error" role="alert">
      <h3>We couldn’t load this data.</h3>
      <p>{error.message} Check your connection and try again.</p>
      <button className="button" onClick={retry}>
        Try again <Arrow />
      </button>
    </div>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="section-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2>{title}</h2>
      </div>
      {children}
    </div>
  );
}
