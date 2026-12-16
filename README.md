# Defiance

The Rust framework for agentic finance. Pull live market and alternative data, backtest strategies offline, and trade stocks, futures, event contracts and onchain tokens from one codebase.

| Runtime | Package | Install | Guide |
| --- | --- | --- | --- |
| **Rust (default)** | [crates.io/crates/defiance-ai](https://crates.io/crates/defiance-ai) | `cargo add defiance-ai` | [rust/README.md](rust/README.md) |
| TypeScript | [npmjs.com/package/defiance-ai](https://www.npmjs.com/package/defiance-ai) | `npm install defiance-ai` | [typescript/README.md](typescript/README.md) |
| Python | [pypi.org/project/defiance-ai](https://pypi.org/project/defiance-ai/) | `pip install defiance-ai` | [python/README.md](python/README.md) |
| Docs | [docs.defiance.so](https://docs.defiance.so/framework/overview) | Framework reference | [Quickstart](https://docs.defiance.so/framework/quickstart) |

## Prove an idea offline

Pass any OHLCV CSV or rows with a plain-English prompt or callback. Simulates leverage, liquidation, funding, maker and taker fees, partial exits, trailing stops, and SVG or HTML charts.

```rust
use defiance_ai::{backtest_dataframe, BacktestCardOptions, BacktestOptions, DataframeInput};

let res = backtest_dataframe(
    &DataframeInput::Csv(csv_text),
    BacktestOptions::new("SOL-PERP").prompt(
        "Long 10x when score > 1.0, scale out 30% at +3% move stop to breakeven, 30% at +6%, trail by 2%, 1 bps 8h funding",
    ),
)?;
println!("Return {:.2}%  Win rate {:?}", res.stats.return_pct, res.stats.win_rate);
res.save_svg("card.svg", BacktestCardOptions::default())?;
```

## Run live

Pull live feeds, run cloud replays, and trade across connected venues.

```rust
use defiance_ai::{DefianceClient, RunBacktestOptions};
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
