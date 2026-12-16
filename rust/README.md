# Defiance (Rust)

The Rust framework for agentic finance. Run local causal simulations with real perpetual mechanics and Quiet Ledger charts, pull live market and alt feeds from Defiance AI Studio (`https://defiance.so`), build FlowGraphs, stream SSE state, and route guarded execution on Defiance (`https://api.defiance.so`) and connected venues.

## Install

Requires Rust 1.89+. Add the `defiance` crate from `defiance-eng/defiance`:

```toml
[dependencies]
defiance = { git = "https://github.com/defiance-eng/defiance" }
```

For offline local backtesting and chart export with zero HTTP dependencies:

```toml
[dependencies]
defiance = { git = "https://github.com/defiance-eng/defiance", default-features = false }
```

## Run a first replay

Paste this into `src/main.rs` and run `cargo run`. This example reads the entry signal and 10× leverage from the first row, fills at the next open, and closes at the final price. With costs set to zero, a move from 100 to 105 returns 50% on the allocated cash.

```rust
use defiance::{backtest_dataframe, BacktestOptions, DataframeInput};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let csv = "ts,open,close,signal,lev
2026-01-01T00:00:00Z,100,100,1,10
2026-01-01T01:00:00Z,100,102,,1
2026-01-01T02:00:00Z,102,105,,1";
    let result = backtest_dataframe(
        &DataframeInput::Csv(csv.into()),
        BacktestOptions::new("DEMO-PERP")
            .signal_column("signal")
            .leverage_column("lev")
            .fee_bps(0.0),
    )?;
    assert!((result.stats.return_pct - 50.0).abs() < 1e-8);
    assert_eq!(result.stats.win_rate, Some(100.0));
    println!("{:.2}%", result.stats.return_pct);
    Ok(())
}
```

To try a prompt on the same data, replace the two column setters with `.prompt("Long when signal > 0, leverage from lev")`. Explicit builder settings take precedence over the corresponding prompt values, including `.leverage(1.0)` and `.fee_bps(0.0)`.

In Rust 0.2, undefined metrics such as win rate without exits, or profit factor without losses, return `None`. Use `stats.position_win_rate_pct` to count a position with several partial exits once. Use `SignalOrder::reduce_initial(30.0)` for 30% of the original size or `SignalOrder::reduce(30.0)` for 30% of the remainder.

## Local causal backtest

Run any OHLCV dataframe or CSV offline with perpetual leverage, isolated liquidation, UTC funding boundaries, maker/taker fee tiers, partial exits, and dynamic trailing/ATR stops.

```rust
use defiance::{
    backtest_dataframe, BacktestCardOptions, BacktestHtmlOptions, BacktestOptions,
    DataframeInput, SignalOrder, TakeProfitTarget,
};

let res = backtest_dataframe(
    &DataframeInput::Csv(csv_text),
    BacktestOptions::new("SOL-PERP")
        .name("SOL Perp Breakout")
        .leverage(10.0)
        .maker_fee_bps(2.0)
        .taker_fee_bps(4.0)
        .funding_rate_bps(1.0)
        .trailing_stop_pct(2.5)
        .breakeven_trigger_pct(3.0)
        .take_profit_targets(vec![
            TakeProfitTarget::profit_pct(3.0, 30.0)
                .of_initial(true)
                .move_stop_to_breakeven(true)
                .reason("TP1 hit"),
            TakeProfitTarget::profit_pct(6.0, 30.0)
                .of_initial(true)
                .activate_trailing_stop(true)
                .reason("TP2 hit"),
        ])
        .strategy(|bar, ctx| {
            let score = bar.feature_f64("score").unwrap_or(0.0);
            if ctx.position.is_none() && score > 1.0 {
                return Some(SignalOrder::long().reason("Score > 1.0"));
            }
            None
        }),
)?;

println!(
    "Return {:.2}% | Win rate {:?} | Funding ${:.2}",
    res.stats.return_pct, res.stats.win_rate, res.stats.total_funding_usd
);
res.save_svg("card.svg", BacktestCardOptions::default())?;
res.save_html("report.html", BacktestHtmlOptions::default())?;
```

## Live feeds, cloud replay, and guarded execution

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

## Full docs

See [docs.defiance.so/sdk/rust](https://docs.defiance.so/sdk/rust) and [docs.defiance.so/sdk/dataframe-backtesting](https://docs.defiance.so/sdk/dataframe-backtesting).
