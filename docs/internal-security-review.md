# Internal security review

Done by the author on 10 December 2026, against the code in this repository. This is an internal review, not an audit by a third party.

Overhang has no server, no accounts, no custody and no transactions. The indexer reads public chain data and the Coingecko API and writes static JSON; the site reads that JSON. So the review focused on secrets, the supply chain, untrusted text reaching the browser or downloads, and the wallet connection.

## What was checked

| Area | Check | Result |
| --- | --- | --- |
| API key | `.env` is gitignored; every commit is scanned for key patterns before it is made | No key in the repository or its history |
| API key | Built site searched for the key, its header name and key-shaped strings | None found |
| API key | GitHub Actions: which steps can read the key | **Hardened, no exposure found:** the key was always a GitHub secret, but it was set for the whole job, so other steps in that job could have read it. Now only the snapshot step gets it |
| API key | Exact-value search for the key in the full git history, tracked files, sample data and Actions logs (12 Dec 2026; only match counts printed) | 0 matches everywhere |
| Supply chain | Actions referenced by moving tags | **Fixed:** every action is pinned to a commit SHA, with the tag in a comment |
| Supply chain | `pnpm audit --prod` | No known vulnerabilities on 10 Dec 2026 |
| Supply chain | Install scripts | Only esbuild may run one; three optional native add-ons pulled in by test tools are explicitly not built |
| Supply chain | Lockfile | Exact versions, `--frozen-lockfile` in CI |
| Browser | `innerHTML`, `dangerouslySetInnerHTML`, `eval`, `new Function` | Not used; React escapes all token names and symbols |
| Downloads | CSV export of study events | Cells starting with `=`, `+`, `-`, `@`, tab or CR are prefixed so spreadsheets do not run them as formulas |
| Downloads | Calendar (.ics) export with hostile token symbols | **Fixed:** a bare carriage return could start a new calendar line; it is now escaped, with a test that fails without the fix |
| Wallet | Which Wallet Standard features are used | Connect and account change only. The app never asks for a signature or a transaction |
| Dev server | Snapshot middleware | Rejects paths outside the snapshot folder and anything that is not `.json` |
| Dev server | Network exposure | **Fixed:** the dev and preview servers listened on all interfaces; they now default to localhost |
| Indexer | Decoding untrusted account bytes | Every read is bounds-checked and throws instead of reading past the data; Jupiter Lock accounts are checked against their Anchor discriminator |
| Data | Numbers that look wrong (no price, thin pools, paper prices, locked value above the whole token's value) | Flagged, kept out of rankings and headline figures, explained in the UI |

## Known limitations

- **Trusted inputs.** The indexer trusts its Solana RPC and the Coingecko API. A malicious RPC could invent locks. Every listed lock links to its account on Solana Explorer and in the Streamflow or Jupiter Lock app so anyone can check it.
- **Memory.** A full scan holds about 400,000 decoded Jupiter Lock accounts in memory (peak about 2.4 GB). Much larger program state would need streaming decoding.
- **Third-party images.** Token images come from URLs in Coingecko's data, so a visitor's browser contacts those hosts.
- **Wallets.** The connect flow was tested against a Wallet Standard test double, not yet with the Phantom, Solflare and Backpack extensions themselves.
- **Static data.** The site is only as fresh as the last snapshot; it shows the snapshot time and a notice when data is more than 36 hours old.
