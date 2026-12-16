# Defiance

A Rust-first backtesting framework for perpetuals, prediction markets, and custom feeds. Replay strategies locally with real perp mechanics and Quiet Ledger charts, or run against live Defiance AI Studio (`https://defiance.so`) and Venue (`https://api.defiance.so`) data.

| Runtime | Requirements | Guide |
| --- | --- | --- |
| **Rust (default)** | Rust 1.80+ | [rust/README.md](rust/README.md) |
| TypeScript | Node.js 20+ | [typescript/README.md](typescript/README.md) |
| Python | Python 3.11+ | [python/README.md](python/README.md) |
| Docs | Quickstart and framework reference | [docs.defiance.so/sdk/quickstart](https://docs.defiance.so/sdk/quickstart/) |

## Local causal backtest

Pass any OHLCV CSV, rows, or dataframe to replay offline with leverage, isolated liquidation, UTC funding boundaries, maker/taker tiers, partial exits, dynamic trailing/ATR stops, and SVG or HTML chart export. Rust, TypeScript, Python, and MCP share the same deterministic replay suite in `fixtures/perp-replays.json`.

```rust
use defiance::{backtest_dataframe, BacktestCardOptions, BacktestOptions, DataframeInput};

let res = backtest_dataframe(
    &DataframeInput::Csv(csv_text),
    BacktestOptions::new("SOL-PERP")
        .signal_column("signal")
        .leverage(5.0)
        .maker_fee_bps(2.0)
        .taker_fee_bps(4.0)
        .funding_rate_bps(1.0),
)?;
println!("Return {:.2}% | Win rate {:?}", res.stats.return_pct, res.stats.win_rate);
res.save_svg("card.svg", BacktestCardOptions::default())?;
```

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

## Cloud replay on Defiance feeds

Public market lookups and Studio backtests work without login. `run_backtest` submits a prompt or `FlowGraph` and polls until the server report finishes.

```rust
use defiance::{DefianceClient, RunBacktestOptions};
use serde_json::json;

let client = DefianceClient::new()?;
let job = client
    .studio()
    .run_backtest(
        json!({ "prompt": "Buy ETH after a 5% daily drop and hold for 7 days." }),
        RunBacktestOptions::default(),
    )
    .await?;
println!("{}", job["result"]["report"]["return_pct"]);
```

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

## Hosts and units

The Venue API uses `https://api.defiance.so` and AI Studio uses `https://defiance.so`. Clients keep those hosts separate. Account actions use a wallet session bound to the issuing origin, so create one client per user in a multi-user server.

Venue amounts use decimal integer strings in six-decimal USDC units (`"1000000"` equals one USDC). Studio fields like `budgetUsd` use dollars, while `amountUnits` and agent portfolio `budget` use base units. Read live deployment addresses from `GET /v1/config` before signing a transaction.
