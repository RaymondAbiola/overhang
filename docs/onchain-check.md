# Computed cliffs against what happened on chain

Overhang computes when each lock releases and how much, from the lock contracts' own data. This page checks those numbers against something we did not compute: the transactions in which recipients actually received their tokens.

**Method.** The committed sample (`data/sample`) has 58 locks whose cliff passed in the 60 days before the snapshot, on 9 tokens (dust cliffs under one token skipped). The script takes the two largest per token, 13 locks covering all 9 tokens, reads each lock account's transactions from a Solana RPC, oldest first, and finds the first one in which the recipient's balance of that token went up. It compares that receipt with our computed cliff time and amount. No API key is needed.

**Reproduce:** `pnpm --filter @overhang/indexer verify-cliffs ../../data/sample 13` ([`packages/indexer/src/cli-verify-cliffs.ts`](../packages/indexer/src/cli-verify-cliffs.ts)). Run on 15 December 2026.

**What a contradiction would look like:** a recipient receiving tokens before the computed cliff time.

Snapshot 2026-12-14 11:45 UTC: 13 locks, the two largest per token, out of 58 with a cliff in the 60 days before it.

| Token | Lock | Our cliff (UTC) | Our cliff amount | First receipt on chain (UTC) | Amount received | Result | Transaction |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PUMP | [BicB…z3Cp](https://app.streamflow.finance/contract/solana/mainnet/BicBfPo79AGHQSxZMCsAZj7GiHqRf2RVvMnJP5avz3Cp) | 2026-11-17 19:00 | 166,483,333 | 2026-11-17 19:00 | 166,483,333 | exact, same minute | [5bzuJieF…](https://solscan.io/tx/5bzuJieFtHtAvBdUmq4MzgcTSUydJ8tv3v5ukgbAAiK3kWogG8R8hfFGKR1JieJ1AgsT2ct6KTGEhFVjra5N1JA9) |
| WINGS | [G2nc…BfzB](https://app.streamflow.finance/contract/solana/mainnet/G2ncRenf3PbvtvNxV5wLg6c758xxcdAYYZHwoqNnBfzB) | 2026-10-21 22:00 | 68,500,000 | 2026-10-21 22:00 | 68,500,000 | exact, same minute | [5PwFWMAe…](https://solscan.io/tx/5PwFWMAeFYjeginEfGxNLCzmU32TdhkuHinVo8dFbuaZaVTwiNZi4TSgineyW5aqaw2QXQV4NYFUcwkKuCMfEr3G) |
| WINGS | [GS9H…vEpH](https://app.streamflow.finance/contract/solana/mainnet/GS9H8z9zSBPf6mLfN62WJQffvnjUemmCiFjGXYrbvEpH) | 2026-10-21 22:00 | 48,500,000 | 2026-10-21 22:00 | 48,500,000 | exact, same minute | [2WDFnwz9…](https://solscan.io/tx/2WDFnwz93fKB5JWFtbHRH68kUqrLLSNhCS4wsJLDN6HcDNccFVfhWcwf9JUeKmPmTWSXh1L9u5ngjgdenkt5XMhY) |
| KMNO | [z322…8k42](https://app.streamflow.finance/contract/solana/mainnet/z322aJwUL48YnkZoP7HzFSr3XabTYqSexaaBJMf8k42) | 2026-12-14 07:00 | 17,500,000 | not claimed yet |  | unlocked, not yet withdrawn |  |
| PANGEA | [ou8M…R6zW](https://app.streamflow.finance/contract/solana/mainnet/ou8M2oj3byMTRmaxispdbh82pKmew7NLDt6Yy36R6zW) | 2026-10-23 21:10 | 8,791,860 | 2026-10-23 21:10 | 8,791,860 | exact, same minute | [4YUUfnoc…](https://solscan.io/tx/4YUUfnocR3T2rcBjzLc3JVrkRqAr8bAMVfeVR5Vt4monmbN51GrHeia5STZJMEHYAgLUSZnaMXs5QiszVsK8oVyD) |
| PUMP | [6LTq…Fr2Q](https://app.streamflow.finance/contract/solana/mainnet/6LTqAxgN4wacZkSKg1mRm5s5ND4VPjHspvfWVVhzFr2Q) | 2026-10-15 18:00 | 6,247,500 | 2026-10-15 18:00 | 6,247,500 | exact, same minute | [2WdJen2U…](https://solscan.io/tx/2WdJen2UoGRAN5tpd58SGmeRKyaxJNZevhQ9jor4qTbmo6E8hFZh1nasYzRUZdaWxzSYvfziYaXF98HSuxvEZ8du) |
| CARDS | [Ed3Y…ZCMF](https://app.streamflow.finance/contract/solana/mainnet/Ed3Y4AaoxBQaHTX4t1CHxK3ik6n3rA1cYFrLpJa6ZCMF) | 2026-10-29 14:59 | 1,333,333 | 2026-10-29 18:14 | 333,333 | partial withdrawal, after the cliff | [5FgZ3X7U…](https://solscan.io/tx/5FgZ3X7UD9x1662Rh3kEWGVij5wshbMrDVwTEQ9AtRsT8Ykxm7Z9sFTVDphiS9BrU6kMrMsdco4oj3McNHEWHy1s) |
| DSF | [F81C…4Lhg](https://lock.jup.ag/escrow/F81C3dQJc8CA3Grk4jpJf4mKEou5UigDjzS8AZpV4Lhg) | 2026-10-28 16:00 | 360,000 | not claimed yet |  | unlocked, not yet withdrawn |  |
| RIV | [EBEQ…dowm](https://app.streamflow.finance/contract/solana/mainnet/EBEQ1aKWT74jMiu7jyp9aUNJV9nQnDZ4SgTDJk8Pdowm) | 2026-11-10 20:00 | 226,269 | 2026-11-10 20:00 | 226,269 | exact, same minute | [3PySMeXp…](https://solscan.io/tx/3PySMeXppoB7udKc6oQ3S7opG75hVY9Dwkw7LkmGfqPPCJjSoWnkyufvwwRSNqnfxkLPpNTa6GCLtuSGomkokDyn) |
| RIV | [DZUW…gcJi](https://app.streamflow.finance/contract/solana/mainnet/DZUW2rp7EHDpsaeu42c217sPvCBKkehF8v4scT62gcJi) | 2026-11-30 20:00 | 201,288 | 2026-11-30 20:00 | 201,288 | exact, same minute | [KTn4Whum…](https://solscan.io/tx/KTn4Whum8HU3bQzKeCMDdwqCeCunLLoKSsMDiVG9SnpY4bEqHjbKiY3TBo36Bj9L7AYCmFBVHTcZi2Ym7aPztx3) |
| PAYAI | [G99m…fmK5](https://lock.jup.ag/escrow/G99mvabLZPp9qDohY5QYTTogXFvWsH6S2A6w3oY3fmK5) | 2026-11-25 13:00 | 11,362 | 2026-11-25 15:51 | 11,362 | exact, 172 min after | [2Aty4hwy…](https://solscan.io/tx/2Aty4hwyZmjTP6hYcbokzswB2kAi2EGBzHfczikXLCThTWaWAe8JpVZHZW8eXtoLn7TrSbnhfN1ZdWQpN88tXKcE) |
| NNBT | [FrKm…W7JD](https://lock.jup.ag/escrow/FrKmFQGtCzV8RtWjhqga7XGVQgVsdGGBUYGw5cWDW7JD) | 2026-11-29 12:00 | 39 | 2026-11-29 12:11 | 39 | exact, 11 min after | [22GzZicE…](https://solscan.io/tx/22GzZicEP1B9rXjner56MrSvcHBqT1VroGQ2GYRqKFPf6JUsHHcXm5RzY7kTn57v5Zgfke4uQnZvkoiHamJbk3bT) |
| NNBT | [ANeL…g6BL](https://lock.jup.ag/escrow/ANeL7qejsQFJXhZY6WADC3EfuxJuTzkGSNqSg4T3g6BL) | 2026-12-02 02:00 | 33 | 2026-12-02 13:38 | 33 | exact, 699 min after | [5wxtjaX9…](https://solscan.io/tx/5wxtjaX9tyJbMNXLrPyCFquPtk6h7gPW1nFrpDJniGzFtxGhzSNWLdwXBVAsQuQcwZK5ZERz6tdxXG4zPBVmqL5o) |

Of 13 locks: 10 exact (the computed amount, at or after the computed time), 1 partial withdrawal after the cliff, 0 larger first withdrawals, 2 not claimed yet. Receipts before the computed cliff: 0.

**Reading the results.**

- **Exact:** the recipient received exactly the computed amount. Seven arrived in the same minute as the computed cliff (most likely Streamflow's automatic withdrawal); the rest were claimed later.
- **Partial withdrawal (CARDS):** Streamflow lets a recipient withdraw part of what has unlocked. This recipient took 333,333 tokens after the cliff, then withdrew in pieces until 29 November; all of it adds up to 2,666,666 tokens, which matches the 2,666,667 still locked out of 5,333,333 in our data.
- **Not claimed yet:** the tokens unlocked on schedule but are still sitting in the lock. An unlock makes tokens available; it does not mean anyone has sold them.
- **No receipt came before a computed cliff.**
