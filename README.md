# Defiance

The Rust framework for agentic finance. Backtest custom data locally, pull live feeds, and trade perpetuals, prediction markets, and LPs from one codebase.

| Runtime | Install | Guide |
| --- | --- | --- |
| **Rust (default)** | `cargo add defiance` | [rust/README.md](rust/README.md) |
| TypeScript | `npm install defiance-sdk` | [typescript/README.md](typescript/README.md) |
| Python | `pip install defiance-sdk` | [python/README.md](python/README.md) |
| Docs | Framework reference | [docs.defiance.so](https://docs.defiance.so/sdk/overview) |

## Backtest custom data locally

Pass any OHLCV CSV or rows with a plain-English prompt or callback. Runs offline with leverage, liquidation, funding, maker and taker fees, partial exits, trailing stops, and SVG or HTML charts.

```rust
use defiance::{backtest_dataframe, BacktestCardOptions, BacktestOptions, DataframeInput};

let res = backtest_dataframe(
    &DataframeInput::Csv(csv_text),
    BacktestOptions::new("SOL-PERP").prompt(
        "Long 10x when score > 1.0, scale out 30% at +3% move stop to breakeven, 30% at +6%, trail by 2%, 1 bps 8h funding",
    ),
)?;
println!("Return {:.2}%  Win rate {:?}", res.stats.return_pct, res.stats.win_rate);
res.save_svg("card.svg", BacktestCardOptions::default())?;
```

## Backtest on live Defiance feeds

Public market lookups and cloud replays work without sign-in.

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
