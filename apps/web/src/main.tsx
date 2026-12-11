import { Component, StrictMode, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { SnapshotSummary } from "@overhang/core";
import "@fontsource/newsreader/latin-400.css";
import "@fontsource/newsreader/latin-500.css";
import "@fontsource/newsreader/latin-600.css";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "./style.css";
import { SNAPSHOT_CHANGED, useData } from "./data";
import {
  Arrow,
  Attribution,
  Empty,
  ErrorState,
  Loading,
  SummaryContext,
} from "./components";
import { DAY, timestamp } from "./lib";
import { parseViewState, routePath, viewHash } from "./view-state";
import type { ViewState } from "./view-state";
import { ViewContext, ViewLink } from "./ViewLink";
import Home from "./Home";
import Token from "./Token";
import Study from "./Study";
import Me from "./Me";
import Method from "./Method";

const navigation = [
  { href: "#/", label: "Unlocks" },
  { href: "#/study", label: "Study" },
  { href: "#/me", label: "My unlocks" },
  { href: "#/method", label: "Method" },
];
function Brand() {
  return (
    <ViewLink className="brand" href="#/" aria-label="Overhang home">
      <svg viewBox="0 0 28 28" aria-hidden="true">
        <path d="M2 3h24v5H2zm0 9h16v5H2zm0 9h8v5H2z" fill="currentColor" />
      </svg>
      <span>
        overhang<span className="brand-period">.</span>
      </span>
    </ViewLink>
  );
}

class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <div className="error-boundary">
          <ErrorState
            error={new Error("The snapshot has an unexpected format.")}
            retry={() => window.location.reload()}
          />
        </div>
      );
    return this.props.children;
  }
}

function App() {
  const resource = useData<SnapshotSummary>("summary.json");
  const reloadSummary = resource.retry;
  useEffect(() => {
    window.addEventListener(SNAPSHOT_CHANGED, reloadSummary);
    return () => window.removeEventListener(SNAPSHOT_CHANGED, reloadSummary);
    // retry only bumps a counter, so the first one stays valid
  }, []);
  const [route, setRoute] = useState(window.location.hash || "#/");
  const [now, setNow] = useState(Date.now());
  const main = useRef<HTMLElement>(null);
  const pathname = routePath(route);
  const currentPath = useRef(pathname);
  useEffect(() => {
    const change = () => {
      const next = window.location.hash || "#/";
      setRoute(next);
      if (routePath(next) !== currentPath.current) {
        window.scrollTo({ top: 0 });
        // focus for screen readers without scrolling the header out of view
        requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
      }
      currentPath.current = routePath(next);
    };
    window.addEventListener("hashchange", change);
    const interval = window.setInterval(() => setNow(Date.now()), 60000);
    return () => {
      window.removeEventListener("hashchange", change);
      window.clearInterval(interval);
    };
  }, []);
  const section = pathname.startsWith("/token/") ? "/" : pathname;
  useEffect(() => {
    document.title = `${pathname.startsWith("/token/") ? "Token schedule" : (navigation.find((item) => item.href === `#${pathname}`)?.label ?? "Unlocks")} | Overhang`;
  }, [pathname]);
  const source =
    (import.meta.env.VITE_GITHUB_URL as string | undefined) ||
    "https://github.com/RaymondAbiola/overhang";
  const summary = resource.data;
  const state = parseViewState(
    route,
    summary ? Math.floor(summary.asOfUnix / DAY) : undefined,
  );
  const update = (patch: Partial<ViewState>) => {
    const hash = viewHash(pathname, { ...state, ...patch });
    window.history.replaceState(null, "", hash);
    setRoute(hash);
  };
  return (
    <ViewContext.Provider value={{ state, path: pathname, update }}>
      <SummaryContext.Provider value={summary}>
        <a
          className="skip-link"
          href="#main-content"
          onClick={(event) => {
            event.preventDefault();
            main.current?.focus();
          }}
        >
          Skip to content
        </a>
        <header className="site-header">
          <div className="header-inner">
            <Brand />
            <nav aria-label="Main navigation">
              {navigation.map((item) => (
                <ViewLink
                  key={item.href}
                  href={item.href}
                  aria-current={
                    item.href === `#${section}` ? "page" : undefined
                  }
                >
                  {item.label}
                </ViewLink>
              ))}
            </nav>
            <span className="header-label">Independent on-chain research</span>
          </div>
        </header>
        <main id="main-content" className="site-main" tabIndex={-1} ref={main}>
          {summary && now / 1000 - summary.asOfUnix > 36 * 3600 && (
            <aside className="notice stale" role="status">
              This snapshot is more than 36 hours old. Prices and schedules may
              have changed. Last snapshot: {timestamp(summary.asOfUnix)}.{" "}
              <button className="text-button" onClick={resource.retry}>
                Refresh data
              </button>
            </aside>
          )}
          {resource.loading ? (
            <Loading label="Loading the Overhang snapshot" />
          ) : resource.error ? (
            <ErrorState error={resource.error} retry={resource.retry} />
          ) : summary ? (
            <ErrorBoundary key={pathname}>
              {pathname === "/" ? (
                <Home />
              ) : pathname === "/study" ? (
                <Study />
              ) : pathname === "/me" ? (
                <Me />
              ) : pathname === "/method" ? (
                <Method />
              ) : pathname.startsWith("/token/") ? (
                <Token key={pathname} mint={pathname.slice(7)} />
              ) : (
                <Empty title="This page isn’t here">
                  <ViewLink href="#/">
                    Back to unlocks <Arrow />
                  </ViewLink>
                </Empty>
              )}
            </ErrorBoundary>
          ) : null}
        </main>
        <footer className="site-footer">
          <div className="footer-top">
            <Brand />
            <p>
              Solana supply, in perspective.
              <br />
              Read from the contracts. Put in market context.
            </p>
            <div>
              <Attribution />
              {source && /^https:\/\/github\.com\//.test(source) ? (
                <a href={source} target="_blank" rel="noreferrer">
                  View on GitHub <Arrow diagonal />
                </a>
              ) : (
                <a href="https://github.com" target="_blank" rel="noreferrer">
                  GitHub <Arrow diagonal />
                </a>
              )}
            </div>
          </div>
          <div className="footer-bottom">
            <span>
              {summary
                ? `Snapshot: ${timestamp(summary.asOfUnix)}`
                : "Snapshot unavailable"}
            </span>
            <span>Not financial advice.</span>
            <span className="footer-links">
              <ViewLink href="#/method">Sources & limitations</ViewLink>
              {" · "}
              <a href={`${import.meta.env.BASE_URL}third-party-licenses.txt`}>Licenses</a>
            </span>
          </div>
        </footer>
      </SummaryContext.Provider>
    </ViewContext.Provider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
