# Defiance

The Rust framework for agentic finance. Pull live market and alternative data, prove strategies offline under real perpetual and venue mechanics, validate out of sample, and route capital across venues from one codebase.

| Runtime | Requirements | Guide |
| --- | --- | --- |
| **Rust (default)** | Rust 1.89+ | [rust/README.md](rust/README.md) |
| TypeScript | Node.js 20+ | [typescript/README.md](typescript/README.md) |
| Python | Python 3.11+ | [python/README.md](python/README.md) |
| Docs | Quickstart and framework reference | [docs.defiance.so/sdk/quickstart](https://docs.defiance.so/sdk/quickstart/) |

Start with the [runnable Rust example](rust/README.md#run-a-first-replay). Use the SDK directly to keep data on your machine. Hosted MCP receives the dataframe you send.

## Prove an idea offline (custom data + prompt or callback)

Pass any OHLCV CSV, rows, or dataframe along with a plain-English `prompt`, a causal callback, a `signal_column`, or a `rule`. Run offline with perpetual leverage, isolated liquidation, UTC funding boundaries, maker/taker tiers, partial exits, dynamic trailing/ATR stops, and Quiet Ledger SVG or HTML charts. Rust, TypeScript, Python, and MCP all verify against the same deterministic replay fixtures in `fixtures/perp-replays.json` and prompt cases in `fixtures/perp-prompts.json`.

```rust
use defiance::{backtest_dataframe, BacktestCardOptions, BacktestOptions, DataframeInput};

let res = backtest_dataframe(
    &DataframeInput::Csv(csv_text),
    BacktestOptions::new("SOL-PERP").prompt(
        "Long 10x when score > 1.0, scale out 30% at +3% move stop to breakeven, \
         30% at +6% activate trailing stop, trail remaining by 2%, 2 bps maker, 4 bps taker, 1 bps 8h funding",
    ),
)?;
println!("Return {:.2}% | Win rate {:?}", res.stats.return_pct, res.stats.win_rate);
res.save_svg("card.svg", BacktestCardOptions::default())?;
```

```ts
import { writeFileSync } from "node:fs";
import { backtestDataframe } from "defiance-sdk";

const res = backtestDataframe(rows, {
  pair: "SOL-PERP",
  prompt: "Long 10x when score > 1.0, scale out 30% at +3% move stop to breakeven, 30% at +6% activate trailing stop, trail remaining by 2%, 1 bps 8h funding",
});
console.log(res.stats.returnPct, res.stats.winRate, res.compiledPrompt?.summary);
writeFileSync("card.svg", res.toSvg({ format: "16:9", theme: "dark" }));
```

```python
from defiance_sdk import backtest_dataframe

res = backtest_dataframe(
    df,
    pair="SOL-PERP",
    prompt="Long 10x when score > 1.0, scale out 30% at +3% move stop to breakeven, 30% at +6% activate trailing stop, trail remaining by 2%, 1 bps 8h funding",
)
print(res.stats.return_pct, res.stats.win_rate, res.compiled_prompt.summary)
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
