# Defiance SDK

Build and backtest trading strategies with Defiance AI Studio, or connect to the Defiance venue to discover markets, quote an order and track settlement.

| Client | Requirements | Start here |
| --- | --- | --- |
| TypeScript | Node.js 20+ or a browser with Fetch | [Install and make your first request](typescript/README.md) |
| Python | Python 3.11+ | [Install and make your first request](python/README.md) |

The venue API uses `https://api.defiance.so`. AI Studio uses `https://defiance.so`. The clients keep these hosts separate. A public market or strategy lookup needs no login. Account operations use a wallet session tied to the origin that issued it.

Venue amounts use decimal integer strings in six-decimal USDC units. For example, `"1000000"` is one USDC. Studio fields such as `budgetUsd` are dollar amounts. Fields such as `amountUnits` and the agent portfolio’s `budget` use base units. Read the live deployment from `GET /v1/config` before signing a transaction.

A Studio backtest can finish immediately or return a queued job. Reuse its ID to read the result. A live order can return a confirmation preview or an intent that is awaiting execution. Keep that ID and check its status before deciding whether the order needs further action.
