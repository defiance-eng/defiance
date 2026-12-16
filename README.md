# Defiance SDK

Server clients for Defiance AI Studio (`https://defiance.so`) and the Defiance Venue API (`https://api.defiance.so`). Read live markets, run backtests, quote orders, and manage deployments from TypeScript or Python.

| Client | Requirements | Guide |
| --- | --- | --- |
| TypeScript | Node.js 20+ | [typescript/README.md](typescript/README.md) |
| Python | Python 3.11+ | [python/README.md](python/README.md) |
| Docs | Quickstart and API reference | [docs.defiance.so/sdk/quickstart](https://docs.defiance.so/sdk/quickstart/) |

## Backtest an idea

Public market lookups and Studio backtests work without login. `runBacktest` starts a job on the server and polls until it finishes.

```ts
import { DefianceClient } from "defiance-sdk";

const client = new DefianceClient();
const job = await client.studio.runBacktest({
  prompt: "Buy ETH after a 5% daily drop and hold for 7 days.",
});
console.log(job.result?.report?.return_pct, job.result?.report?.max_drawdown_pct);
```

```python
from defiance_sdk import DefianceClient

with DefianceClient() as client:
    job = client.studio.run_backtest({
        "prompt": "Buy ETH after a 5% daily drop and hold for 7 days.",
    })
    print(job["result"]["report"]["return_pct"], job["result"]["report"]["max_drawdown_pct"])
```

## Local dataframe backtest

Pass your own OHLCV rows or DataFrame to run offline with fees, leverage, funding, and SVG or HTML chart export. Full options live at [docs.defiance.so/sdk/dataframe-backtesting](https://docs.defiance.so/sdk/dataframe-backtesting).

```ts
import { writeFileSync } from "node:fs";
import { backtestDataframe } from "defiance-sdk";

const res = backtestDataframe(rows, { pair: "SOL-PERP", signalColumn: "signal", leverage: 5 });
console.log(res.stats.returnPct, res.stats.winRate);
writeFileSync("card.svg", res.toSvg({ format: "16:9", theme: "dark" }));
```

```python
from defiance_sdk import backtest_dataframe

res = backtest_dataframe(df, pair="SOL-PERP", signal_column="signal", leverage=5)
print(res.stats.return_pct, res.stats.win_rate)
res.save_svg("card.svg", format="16:9", theme="dark")
```

## Hosts and units

The venue API uses `https://api.defiance.so` and AI Studio uses `https://defiance.so`. Clients keep those hosts separate. Account actions use a wallet session bound to the issuing origin, so create one client per user in a multi-user server.

Venue amounts use decimal integer strings in six-decimal USDC units (`"1000000"` equals one USDC). Studio fields like `budgetUsd` use dollars, while `amountUnits` and agent portfolio `budget` use base units. Read live deployment addresses from `GET /v1/config` before signing a transaction.
