# Defiance

The Rust framework for agentic finance. Backtest custom data locally, export SVG or HTML charts, pull live market feeds, and trade across venues.

## Install

Requires Rust 1.89 or later. Published on [crates.io](https://crates.io/crates/defiance-ai).

```sh
cargo add defiance-ai
```

For offline backtesting and chart export with zero HTTP dependencies, disable default features in `Cargo.toml`.

```toml
[dependencies]
defiance-ai = { version = "0.2", default-features = false }
```

## Backtest custom data

Pass any OHLCV CSV or rows with a plain-English prompt, a `signal_column`, or a callback. Simulates perpetual leverage, isolated liquidation, 8-hour funding, maker and taker fees, partial exits, and trailing or ATR stops.

```rust
use defiance_ai::{backtest_dataframe, BacktestCardOptions, BacktestOptions, DataframeInput};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let csv = "ts,open,close,score\n\
2026-01-01T00:00:00Z,100,100,1.5\n\
2026-01-01T01:00:00Z,100,103,0.4\n\
2026-01-01T02:00:00Z,103,106,0.2";

    let res = backtest_dataframe(
        &DataframeInput::Csv(csv.into()),
        BacktestOptions::new("SOL-PERP").prompt(
            "Long 10x when score > 1.0, scale out 30% at +3% move stop to breakeven, 30% at +6%, trail by 2%, 1 bps 8h funding",
        ),
    )?;
    println!("Return {:.2}%  Win rate {:?}", res.stats.return_pct, res.stats.win_rate);
    res.save_svg("card.svg", BacktestCardOptions::default())?;
    Ok(())
}
```

## Run live

Public market lookups and cloud backtests work without sign-in. Attach a wallet session to manage saved strategies and execute live orders.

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

// Or call any Defiance MCP tool directly
let markets = client.mcp().call("defiance_studio_flow_markets", json!({})).await?;
```

## Docs

Full reference and examples live at [docs.defiance.so/framework/rust](https://docs.defiance.so/framework/rust) and [docs.defiance.so/framework/dataframe-backtesting](https://docs.defiance.so/framework/dataframe-backtesting).
