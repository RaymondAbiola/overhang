# Overhang design

The suggested editorial direction is retained: warm paper, Newsreader headlines, IBM Plex Sans, hairline rules and restrained green and brick accents. The home page uses a date-led release list beside a short explanation, with market rankings below, so readers encounter the schedule before the ratios. A single green panel explains heavy pressure using the actual headline count rather than decorative dashboard metrics.

## Decisions

- All values come from the snapshot. Empty study data produces an explicit non-result, while parameters, exclusions, size buckets and empty downloads remain inspectable.
- Pressure follows the selected 7, 30 or 90-day window on home. Token detail consistently uses 30 days.
- Weekly token amounts keep the full-year chart readable on phones. The same buckets are available as a table and CSV. Dollar charts are never used for flagged tokens.
- Search includes unreliable tokens but never presents their dollar values as rankings. On detail pages, flagged figures have keyboard and tap-accessible explanations.
- Hash routes keep deep links portable to GitHub Pages. Fonts are bundled locally. No analytics, wallet signing or transaction features are used.
- Wallet discovery uses Wallet Standard, with registration and account-change listeners. Any public address can also be looked up without a wallet.

## Browser review

Start the app as described in README.md. Review desktop and 360px layouts for all four navigation sections and at least one token. Use real snapshot mints through search rather than invented examples.

Review states: throttle network for loading; block a JSON request for retry; request an unknown mint for not-found; choose a window and pressure combination without results for empty filtering; look up an address absent from the recipient index for no locks; reject a wallet connection for refusal. Staleness follows the live clock and snapshot timestamp. The current empty study is intentional. A flagged token is reachable through the search index; image failures render a monogram.
