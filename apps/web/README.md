# Overhang web

Static React and TypeScript site for the snapshot the indexer writes. It is part of the pnpm workspace; install once from the repository root.

```sh
pnpm install
pnpm --filter @overhang/web dev
```

Open http://localhost:5173/overhang/. In development, Vite serves snapshot files at `/overhang/data/` from `.data/snapshot` when a local indexer run exists, and otherwise from the dated real sample in `data/sample`. Set `OVERHANG_DATA` to serve another snapshot directory.

## Build and preview

```sh
pnpm --filter @overhang/web build
cp -r data/sample apps/web/dist/data   # or .data/snapshot after an indexer run
pnpm --filter @overhang/web preview
```

`WEB_BASE` defaults to `/overhang/` for GitHub Pages; set `WEB_BASE=/` for root hosting. Routes use hashes so deep links work on static hosting. `VITE_GITHUB_URL` overrides the source link in the footer.

## Checks

`pnpm check` from the root runs typecheck, lint and tests for this package with the rest of the workspace. Read `DESIGN.md` for the design decisions.
