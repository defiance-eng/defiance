# Defiance

The Rust framework for agentic finance. Pull live market and alternative data, prove strategies offline under real perpetual and venue mechanics, validate out of sample, and route capital across venues from one codebase.

| Runtime | Requirements | Guide |
| --- | --- | --- |
| **Rust (default)** | Rust 1.80+ | [rust/README.md](rust/README.md) |
| TypeScript | Node.js 20+ | [typescript/README.md](typescript/README.md) |
| Python | Python 3.11+ | [python/README.md](python/README.md) |
| Docs | Quickstart and framework reference | [docs.defiance.so/sdk/quickstart](https://docs.defiance.so/sdk/quickstart/) |

## Prove an idea offline

Replay any OHLCV CSV, rows, or dataframe locally with perpetual leverage, isolated liquidation, UTC funding boundaries, maker/taker tiers, partial exits, dynamic trailing/ATR stops, and Quiet Ledger SVG or HTML charts. Rust, TypeScript, Python, and MCP all verify against the same deterministic replay fixtures in `fixtures/perp-replays.json`.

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

## Run on live Defiance feeds and route capital

Public market lookups, Studio feeds, and cloud replays work without sign-in. Add a wallet session to manage saved strategies, stream live SSE account and agent runs, and execute guarded live actions.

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

The Venue API uses `https://api.defiance.so` and AI Studio uses `https://defiance.so`. Clients keep those hosts separate. Account and live execution calls use a wallet session bound to the issuing origin, so create one client per user in a multi-user service.

Venue amounts use decimal integer strings in six-decimal USDC units (`"1000000"` equals one USDC). Studio fields like `budgetUsd` use dollars, while `amountUnits` and agent portfolio `budget` use base units. Read live deployment addresses from `GET /v1/config` before signing a transaction.
