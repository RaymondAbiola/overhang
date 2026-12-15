# Overhang

**Token unlocks for the Solana long tail, read straight from the lock contracts on chain and put in market context with the Coingecko API.**

Overhang reads every Streamflow and Jupiter Lock account on Solana and shows when supply unlocks for nearly 20,000 tokens, most of them small, and how big each release is next to the token's on-chain volume and pool liquidity. Tokens with reliable market data get a full calendar entry, and a study of past unlocks asks whether unlocks move prices.

[Live site](https://raymondabiola.github.io/overhang/) · [Demo video, 2:50](https://youtu.be/7TuYKflveuU) · [On X](https://x.com/raymondintell/status/2132701740751339829) · [Method](https://raymondabiola.github.io/overhang/#/method) · [Data (JSON)](https://raymondabiola.github.io/overhang/data/summary.json)

**Who it's for**

- **Holders of small Solana tokens** who want to know what unlocks next, and whether it is big for that market.
- **Traders** sizing up supply pressure, with the perpetual futures markets where a token can be hedged or shorted.
- **Researchers and journalists** who want the open data and a careful study of what unlocks do to prices.

Free, with no account. Connecting a wallet is optional and read-only; Overhang never asks to sign anything. Not financial advice.

[![CI](https://github.com/RaymondAbiola/overhang/actions/workflows/ci.yml/badge.svg)](https://github.com/RaymondAbiola/overhang/actions/workflows/ci.yml)

- **Refresh:** a scheduled GitHub Action checks every hour and rebuilds from chain and Coingecko once the live data is more than 5 hours old. GitHub often delays or skips scheduled runs, so every page shows the time of its snapshot.
- **Track:** Long Tail hackathon (Coingecko API x Superteam), Analytics, Data & Media
- **New project:** all code here was written from 10 December 2026, inside the hackathon window.

### Try it in 60 seconds

1. Open the [home page](https://raymondabiola.github.io/overhang/): it opens on the heaviest cliff of the next 30 days. On 14 December that was Stairway to gold (GOLD), 89% of its supply on 31 December.
2. Open [GOLD's token page](https://raymondabiola.github.io/overhang/#/token/LRxbtkvPfpctgR6MS52MAwtobrCCY9KiJgKMmpPpump): that release next to its on-chain volume and pool liquidity, the year's release chart, and each lock with a link to its account on chain.
3. Open the [study](https://raymondabiola.github.io/overhang/#/study): the result after past cliffs, its interval, and every skipped event with the reason.
4. Open [Collector Crypt (CARDS)](https://raymondabiola.github.io/overhang/#/token/CARDSccUMFKoPRZxt5vt3ksUbxEFEcnZ3H2pd3dKxYjp), a heavy unlock: its page lists the perpetual futures markets where it trades, with links to hedge or short.
5. Download a finding as an image, or paste a wallet into [My unlocks](https://raymondabiola.github.io/overhang/#/me). To run it locally instead, see [Quick start](#quick-start).

![Overhang home page: the unlock calendar and pressure table](docs/screenshots/home.png)

## What Overhang found

From the snapshot of 14 December 2026, 11:45 UTC. The live site refreshes these numbers.

### Upcoming supply

- **19,491 Solana tokens have supply locked** in Streamflow or Jupiter Lock contracts. Only 3,891 have a current price on Coingecko, and **260** have a market deep and active enough to price honestly.
- In the next 30 days, **159 of those tokens release supply worth $26.7M** at snapshot prices. For **29** of them the release is "heavy": at least five days of their on-chain trading volume, or half the liquidity in their pools.
- The heaviest: **89% of Stairway to gold's (GOLD) supply unlocks on 31 December 2026**, worth 298 days of its on-chain trading volume and 46 times the liquidity in its pools, from wallets that locked their own tokens.

### The unlock study: do unlocks move prices in the long tail?

Overhang also looks back. It takes past cliff unlocks read from chain, measures each token's price against SOL around the cliff, and compares that with ordinary stretches of the same token, so each token is judged against its own normal swings.

- **This sample does not show a clear price difference after unlocks.** Across 112 past cliffs on 95 tokens, the median within-token difference over the 14 days after the cliff was 4.9% worse, with a 95% interval from 16.3% worse to 11.7% better. The sample is still compatible with a meaningful negative effect. The 30 days before show no clear difference either.
- For context, [Keyrock](https://keyrock.com/from-locked-to-liquidity-what-16000-token-unlocks-teach-us/) studied 40 large tokens and found 90% of unlocks bring negative price pressure, with ecosystem development unlocks among the few exceptions. That is a different study of different tokens, not a direct contradiction. For long-tail Solana tokens, 112 events are not enough to tell an unlock effect apart from everyday swings, so the calendar tells you when supply arrives, not what the price will do.

These are associations measured on past data, and 34 of the 95 tokens have only one ordinary window to compare against. The primary result is the 14-day window after the cliff, whatever the other windows show. The [study page](https://raymondabiola.github.io/overhang/#/study) shows every interval, every skipped event and why, and lets you download all events. An earlier version compared all events with all ordinary windows; that mixed younger and older tokens and overstated the effect, so each event is now compared only with its own token.

Market data [Powered by Coingecko API](https://www.coingecko.com/en/api/).

## The problem

Token unlocks are one of the most predictable sources of selling in crypto, and the long tail is where nobody is watching them.

| Evidence | Source | Type |
| --- | --- | --- |
| 90% of unlocks create negative price pressure (ecosystem development unlocks are among the few exceptions); team unlocks trigger the worst drops, around -25%; price effects often start 30 days before the unlock. Based on 16,000+ unlock events, but only across **40 tokens**. | [Keyrock, "From Locked to Liquidity: What 16,000+ Token Unlocks Teach Us"](https://keyrock.com/from-locked-to-liquidity-what-16000-token-unlocks-teach-us/) | Independent research |
| Tokenomist, an unlock and tokenomics tracker, says it covers 500+ tokens, about 80% of crypto market cap: the large caps. | [Tokenomist on Product Hunt](https://www.producthunt.com/products/tokenomist) | Company-reported |
| 19,491 Solana tokens have live locks in just two programs. | Measured by this repository: [`packages/indexer/src/scan.ts`](packages/indexer/src/scan.ts), numbers in [`data/sample/summary.json`](data/sample/summary.json) | Reproducible measurement |

So the research covers big tokens, the calendars cover big tokens, and almost none of the nearly 20,000 small Solana tokens with locks on chain have a calendar. A holder of a small token finds out about an unlock when the price moves.

## What Overhang does

1. **Reads every lock on chain.** It scans the Streamflow and Jupiter Lock programs with `getProgramAccounts`, decodes each account itself and computes exactly when each lock releases, to the second, using each program's own release rule.
2. **Prices it with the Coingecko API.** For each token: price, 24-hour on-chain volume, liquidity across its Solana pools, supply. It turns each unlock into dollars, days of on-chain trading volume and share of pool liquidity, and flags any number that should not be trusted (no price, thin market, stale price, a "paper" price no one could sell at).
3. **Publishes it as the pages below,** each with a link that restores its exact view. The heaviest cliff, each token's next release and the study result can also be downloaded as a 1200×630 image.

### Pages

| Page | What it answers |
| --- | --- |
| [Unlocks](https://raymondabiola.github.io/overhang/) | Which tokens release supply soon, and how heavy is it for their market? Opens with the heaviest cliff of the next 30 days, then a day-by-day release timeline you can inspect, and a table you can rank by dollar size, by pressure or by next cliff. |
| [Token](https://raymondabiola.github.io/overhang/#/token/LRxbtkvPfpctgR6MS52MAwtobrCCY9KiJgKMmpPpump) | The next meaningful release and its scale against volume and liquidity, a 30, 90 or 365-day release chart built from every indexed lock, up to 250 of the largest remaining locks with links to Streamflow, Jupiter Lock and Solana Explorer, a calendar file for the next cliff, and any live perpetual futures markets with links to trade or hedge. |
| [Study](https://raymondabiola.github.io/overhang/#/study) | What happened to prices around past unlocks, with method, intervals, skips and downloads. |
| [My unlocks](https://raymondabiola.github.io/overhang/#/me) | Connect a Solana wallet (read only, no signature) or paste any address to see the locks it receives. |
| [Method](https://raymondabiola.github.io/overhang/#/method) | Sources, thresholds, exclusions and limits. |

![A token page: a year of releases and the locks behind it](docs/screenshots/token.png)

![The study: returns around unlocks against ordinary days](docs/screenshots/study.png)

![A downloadable share image of the study result](docs/screenshots/share-study.png)

## How it meets the track and the judging criteria

> "Turn market data into something people read, watch and share: dashboards, research tools, embeddable charts, newsletters, automated reports and data stories about Solana. The bar is insight. Show what the numbers mean, not just the numbers."

| Judging criterion | Where to see it |
| --- | --- |
| **Usefulness:** a real problem for a specific user; would someone use it next week? | A holder of a small Solana token, or of a wallet with locks, sees what unlocks next week and how heavy it is for that market: the home calendar, each token page and [My unlocks](https://raymondabiola.github.io/overhang/#/me). |
| **Coingecko data at work:** the data drives the product, and it's used well | Every dollar figure, ratio and flag, the study's price history, the SOL benchmark, and the perpetual futures markets on each token page. An unlock becomes days of on-chain volume and share of liquidity, not only tokens or dollars. See [How the Coingecko API is used](#how-the-coingecko-api-is-used). |
| **Execution:** it works end to end, and a judge can run it from the README | Live site rebuilt by a scheduled GitHub Action, with the snapshot time on every page; runs from a fresh clone with no key in about 30 seconds (measured with an empty package cache); 258 tests in CI. See [Quick start](#quick-start). |
| **Solana integration:** meaningful use of Solana | The data source is the chain itself: every Streamflow and Jupiter Lock account, decoded by our own code; wallet connect for My unlocks. See [How Solana is used](#how-solana-is-used). |
| **Design and demo:** clear UX and a clear 3-minute story | Editorial layout built for non-specialists, readable on a 360px phone; every state designed (loading, empty, error, stale, flagged); Lighthouse accessibility 100 on all five pages (measured 15 Dec 2026). Watch the [2:50 demo](https://youtu.be/7TuYKflveuU) or see the [screenshots](#pages). |

**The track's lens: is the insight original and accurate, and would people share it?**

- **Original:** each lock program's own app shows its own locks, and the big calendars cover the big tokens; we found nothing that reads every lock across both programs and ranks them by market impact. The study result is our own measurement.
- **Accurate:** computed cliffs match the transactions in which recipients actually received their tokens ([on-chain check](docs/onchain-check.md)), decoders are cross-checked against the protocols' own code on real mainnet accounts ([see the checks](#why-the-numbers-can-be-trusted)), unreliable prices are flagged instead of headlined, and every study number has its interval and sample size.
- **Shareable:** links that restore any view, downloadable images of the key findings with their date, uncertainty and attribution, a calendar file per token, and the full event data for download.

## How the Coingecko API is used

All calls go through the official [`@coingecko/coingecko-typescript`](https://www.npmjs.com/package/@coingecko/coingecko-typescript) SDK in [`packages/indexer/src/coingecko.ts`](packages/indexer/src/coingecko.ts).

| Endpoint | Used for |
| --- | --- |
| `onchain/networks/solana/tokens/multi/{addresses}` | Price, 24h on-chain volume, liquidity across Solana pools, FDV and supply for about 19,000 locked tokens, 30 per call. With `include_inactive_source` for the study, so tokens whose pools died are not silently dropped. |
| `onchain/networks/solana/tokens/{address}/ohlcv/day` | Daily price history around past unlocks. The endpoint returns about six months per call, so the client pages backwards. |
| `coins/solana/market_chart/range` | SOL's daily price, the benchmark every return is measured against. |
| `derivatives/exchanges` and `derivatives/exchanges/{id}` | Every perpetual futures market Coingecko tracks, about 30,000 on about 100 exchanges, each with its coin ID, open interest and a link to the market. Matched to tokens by Coingecko coin ID only, never by symbol. |
| `coins/markets?category=...` | Coingecko's own category lists (stablecoins, liquid staking tokens, wrapped and bridged tokens) to exclude locks that are payments rather than new supply. |

Data is attributed next to every place it appears, following the [attribution guide](https://brand.coingecko.com/resources/attribution-guide).

## How Solana is used

- **The chain is the data source.** [`packages/indexer/src/scan.ts`](packages/indexer/src/scan.ts) reads Streamflow (`strmRqUCoQUgGUan5YhzUZa6KqdzwX5L6FpUxfmKg5m`) and Jupiter Lock (`LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn`) with `getProgramAccounts`, using memcmp filters and byte slices so a full scan of more than 450,000 accounts takes under a minute on the public RPC (35 to 42 seconds in our last runs).
- **Decoding and release maths are ours,** in [`packages/core/src/streamflow.ts`](packages/core/src/streamflow.ts) and [`packages/core/src/jupiterLock.ts`](packages/core/src/jupiterLock.ts), and are checked against the protocols' own code ([see the checks](#why-the-numbers-can-be-trusted)).
- **Wallet:** My unlocks connects any Wallet Standard wallet (Phantom, Solflare, Backpack) to read the address. It never asks for a signature or a transaction.
- Every listed lock links to its account on Solana Explorer and to its page in the Streamflow or Jupiter Lock app.

## Why the numbers can be trusted

| Check | Result | Where |
| --- | --- | --- |
| Computed cliffs against what happened on chain | For 13 recent cliffs (the two largest on each of the 9 tokens with a cliff in the 60 days before the snapshot), the recipient's actual receipt transactions: 10 received exactly the computed amount (7 in the same minute as the computed cliff), 1 withdrew it in parts that add up to our numbers, 2 have not claimed yet, and **none received tokens before the computed cliff time** | [`docs/onchain-check.md`](docs/onchain-check.md), with every transaction linked |
| Streamflow decoder against Streamflow's own SDK (`@streamflow/stream` 13.5.0) | Same fields and same unlocked amount at 13 to 17 probe times on all 42 recorded mainnet accounts, including 8 with rate changes and 4 closed | [`packages/core/test/streamflow.test.ts`](packages/core/test/streamflow.test.ts) |
| Jupiter Lock decoder against Anchor's Borsh coder | Same fields on all 43 recorded mainnet escrows | [`packages/core/test/jupiterLock.test.ts`](packages/core/test/jupiterLock.test.ts) |
| Jupiter Lock decoder against Jupiter's own app | The escrow page on lock.jup.ag shows the same token, amount, creator, recipient and cliff date we decoded | Checked by hand, 10 Dec 2026 |
| Daily release schedules | Add up exactly to the programs' unlock formulas over 400 days on every recorded lock | [`packages/core/test/schedule.test.ts`](packages/core/test/schedule.test.ts) |
| Next release time | On every recorded lock, more is unlocked at the returned second and nothing new one second earlier | same file |
| Full pipeline | Runs end to end on the recorded accounts through a fake RPC that applies real filters and slices; every output file checked | [`packages/indexer/test/pipeline.test.ts`](packages/indexer/test/pipeline.test.ts) |

Thresholds are deliberately simple so they can be stated in one sentence each, and they are listed on the [Method page](https://raymondabiola.github.io/overhang/#/method).

## Internal security review

No server, no accounts, no custody, no transactions. The review checked secrets, the supply chain, untrusted text in the browser and in downloads, and the wallet connection. It made four hardening fixes and lists the remaining limits. The API key is kept only in a GitHub secret and a gitignored `.env`, and the 12 December review found no matches for it in the repository's full history, the sample data or the Actions logs. Details: [`docs/internal-security-review.md`](docs/internal-security-review.md).

## Architecture

```mermaid
flowchart LR
  subgraph Solana
    SF[Streamflow program]
    JL[Jupiter Lock program]
  end
  subgraph Coingecko API
    CG1[tokens multi]
    CG2[token OHLCV]
    CG3[SOL price]
    CG4[categories]
    CG5[derivatives]
  end
  SF -- getProgramAccounts --> IDX
  JL -- getProgramAccounts --> IDX
  IDX[indexer: decode, schedule, price, study] --> SNAP[(snapshot JSON)]
  CG1 --> IDX
  CG2 --> IDX
  CG3 --> IDX
  CG4 --> IDX
  CG5 --> IDX
  SNAP --> WEB[static site on GitHub Pages]
  GHA[GitHub Actions, hourly check] --> IDX
```

| Folder | What lives there |
| --- | --- |
| [`packages/core`](packages/core) | Decoders, release maths, metrics, the study's statistics, and the snapshot types. Pure TypeScript, no network. |
| [`packages/indexer`](packages/indexer) | Solana scans, the Coingecko client with paging, pacing and a disk cache, and the pipeline that writes the snapshot. |
| [`apps/web`](apps/web) | The React site. Reads only the snapshot files. |
| [`data/sample`](data/sample) | A real snapshot (14 Dec 2026, the 260 reliable tokens, every wallet still findable) so the site runs from a fresh clone with no key. |

## Quick start

Requires Node 24 and pnpm 11 (`corepack enable` gives you the pinned pnpm).

```bash
git clone https://github.com/RaymondAbiola/overhang && cd overhang
pnpm install
pnpm --filter @overhang/web dev
```

Open http://localhost:5173/overhang/. With no local snapshot, the site serves the dated real sample in `data/sample`. The sample predates the perpetual futures markets, so those appear only on the live site or in a snapshot you build.

To rebuild a live snapshot you need a Coingecko API key (a Pro or Analyst key gives full history):

```bash
cp .env.example .env     # then fill in COINGECKO_API_KEY
pnpm --filter @overhang/indexer build-snapshot              # about an hour cold (see below)
pnpm --filter @overhang/indexer build-snapshot --no-study   # calendar only, about 3 minutes from a fresh clone
```

With a free Demo key, set `COINGECKO_API_TIER=demo`. The client then paces itself to 25 calls a minute instead of 400, so even the calendar-only build takes much longer, and pool history is limited to the last 180 days. The committed sample needs no key at all.

Price history requests end at the last full UTC day, so a repeat run on the same UTC day reuses the cache and takes about 5 minutes; the first run after midnight UTC fetches most history again.

## Tests

```bash
pnpm check   # typecheck, lint and 258 tests across core, indexer and web
```

CI runs the same on every push.

## Limits

- **History:** Coingecko's on-chain history for most Solana pools starts in 2026, so 95 of the 112 study events are from 2026. Older unlocks rarely qualify, and only events whose token also has ordinary windows are compared.
- **Two programs:** Streamflow and Jupiter Lock only. Tokens vested through other programs or custom contracts are not covered.
- **Prices:** tokens without enough liquidity are listed but never ranked or added to headline figures; see the flags on the Method page.
- **On-chain volume only:** volume and liquidity come from Solana pools. Most long-tail tokens trade nowhere else, but for a token also listed on centralized exchanges (PUMP, JUP), days of volume and share of liquidity overstate the pressure.
- **Odd locks:** some locks carry cliff dates decades away; they are effectively permanent and are shown as dated on chain.
- **Not financial advice.** An unlock makes tokens available; it does not mean anyone will sell.

## What's next

- **Exchange volume for listed tokens:** add Coingecko's coin-level volume for tokens that also trade on centralized exchanges, so their pressure is no longer overstated (see [Limits](#limits)).
- **More vesting programs:** cover other Solana lock and vesting programs beyond Streamflow and Jupiter Lock.
- **Alerts:** a calendar feed or notification for a wallet's or token's next unlock, built on the per-token calendar files that already exist.
- **A larger study:** rerun the study as Coingecko's on-chain history lengthens; more events will narrow the interval and show whether a smaller effect exists.

## License

MIT. Data by Coingecko API, see the attribution on every page.

Dependencies keep their own licenses, all compatible with MIT (checked with `pnpm licenses list`). The site build writes the notices for the code and fonts it ships (MIT, Apache-2.0, SIL OFL 1.1) to `third-party-licenses.txt`, linked from every page footer.
