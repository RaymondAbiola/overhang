# Overhang design

The suggested editorial direction is retained: warm paper, Newsreader headlines, IBM Plex Sans, hairline rules and restrained green and brick accents. A compact opening pairs the snapshot's 30-day totals with the heaviest qualifying cliff by days of trading volume, so a phone's first screen contains an actual token, date and market context. Heavy pressure remains an inline count, and the date-led calendar and rankings follow below.

## Decisions

- All values come from the snapshot. Empty study data produces an explicit non-result, while parameters, exclusions, size buckets and empty downloads remain inspectable.
- The study preserves the existing lead wording while selecting its window at runtime from valid difference intervals that exclude zero. It chooses the interval whose nearest bound is furthest from zero in log returns, with ties preferring after, before, then the whole window; if none qualify, it reports no clear difference. The selection rule is explained with the detailed method below the results.
- The study comparison uses the same percentage-return scale for every window. Each row has HTML labels and values around a responsive SVG interval, so phone labels stay readable; solid and hollow dots also distinguish unlock and ordinary windows. Exact intervals remain available in an expandable table, with stacked values on phones. Supporting prose is reduced to sample coverage, with the history limitation moved into the method.
- Pressure follows the selected 7, 30 or 90-day window on home. Token detail consistently uses 30 days.
- The opening release always covers the next 30 UTC dates from the snapshot, independently of the calendar filters. It shares the calendar's existing $1,000 cliff threshold and excludes unreliable and flagged tokens. It selects the largest ratio of cliff dollar value to 24-hour dollar volume, then earlier date, then mint address for ties. A missing or non-finite volume ratio cannot be ranked. The calendar retains its date ordering. The opening ratio uses this cliff alone, not the token's total 30-day releases.
- Days of volume lead the featured cliff, beside its pool-liquidity multiple and share of total supply. Supply is inferred from `next30d / supplyShare30` when usable. The dollar value is secondary, explicitly at the snapshot price, with a sale-price caveat when the cliff exceeds pool liquidity. The optional wallet-lock sentence requires complete token detail and proof that every contributing release that day has the same funder and recipient; missing or incomplete detail omits it.
- Weekly token amounts keep the full-year chart readable on phones. The same buckets are available as a table and CSV. Dollar charts are never used for flagged tokens.
- Search includes unreliable tokens but never presents their dollar values as rankings. On detail pages, flagged figures have keyboard and tap-accessible explanations.
- Hash routes keep deep links portable to GitHub Pages. Fonts are bundled locally. No analytics, wallet signing or transaction features are used.
- Wallet discovery uses Wallet Standard, with registration and account-change listeners. Any public address can also be looked up without a wallet.

## Browser review

Start the app as described in README.md. Review desktop and 360px layouts for all four navigation sections and at least one token. Use real snapshot mints through search rather than invented examples.

Review states: throttle network for loading; block a JSON request for retry; request an unknown mint for not-found; choose a window and pressure combination without results for empty filtering; look up an address absent from the recipient index for no locks; reject a wallet connection for refusal. Staleness follows the live clock and snapshot timestamp. The study also supports a snapshot containing no eligible events. A flagged token is reachable through the search index; image failures render a monogram.
