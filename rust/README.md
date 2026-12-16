# Defiance (Rust)

The Rust framework for agentic finance. Run local causal simulations with real perpetual mechanics and Quiet Ledger charts, pull live market and alt feeds from Defiance AI Studio (`https://defiance.so`), build FlowGraphs, stream SSE state, and route guarded execution on Defiance (`https://api.defiance.so`) and connected venues.

## Install

Requires Rust 1.80+. Add the `defiance` crate from `defiance-eng/defiance`:

```toml
[dependencies]
defiance = { git = "https://github.com/defiance-eng/defiance", subdirectory = "rust" }
```

For offline local backtesting and chart export with zero HTTP dependencies:

```toml
[dependencies]
defiance = { git = "https://github.com/defiance-eng/defiance", subdirectory = "rust", default-features = false }
```

## Local causal backtest (prompt or callback)

Run any OHLCV dataframe or CSV offline from a plain-English `prompt` (compiled causally against your columns and bar interval) or a typed Rust callback, with perpetual leverage, isolated liquidation, UTC funding boundaries, maker/taker fee tiers, partial exits, and dynamic trailing/ATR stops.

```rust
use defiance::{backtest_dataframe, BacktestCardOptions, BacktestOptions, DataframeInput};

let res = backtest_dataframe(
    &DataframeInput::Csv(csv_text),
    BacktestOptions::new("SOL-PERP").prompt(
        "Long 10x when score > 1.0, scale out 30% at +3% move stop to breakeven, \
         30% at +6% activate trailing stop, trail remaining by 2%, 2 bps maker, 4 bps taker, 1 bps 8h funding",
    ),
)?;
println!("Compiled: {}", res.compiled_prompt.as_ref().unwrap().summary);
res.save_svg("card.svg", BacktestCardOptions::default())?;
```

Or pass a full Rust closure for arbitrary stateful execution logic:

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
