use chrono::{TimeZone, Utc};
use defiance_ai::{
    backtest_dataframe, BacktestCardFormat, BacktestCardOptions, BacktestCardTheme,
    BacktestHtmlOptions, BacktestOptions, CellValue, DataframeInput, DataframeRow, FeeTier, FillOn,
    FundingRateUnit, SignalOrder, TakeProfitTarget, TradeExitReason,
};
use serde_json::{Map, Value};
use std::collections::BTreeMap;

fn make_rows(bars: &[Value]) -> DataframeInput {
    let base = Utc.with_ymd_and_hms(2026, 1, 1, 0, 0, 0).unwrap();
    let mut rows = Vec::with_capacity(bars.len());
    for (i, bar) in bars.iter().enumerate() {
        let mut row: DataframeRow = BTreeMap::new();
        let ts = base.timestamp_millis() + (i as i64) * 8 * 3_600_000;
        row.insert("ts".to_string(), CellValue::Number(ts as f64));
        row.insert("open".to_string(), CellValue::Number(100.0));
        row.insert("close".to_string(), CellValue::Number(100.0));
        if let Some(obj) = bar.as_object() {
            for (k, v) in obj {
                row.insert(k.clone(), CellValue::from(v));
            }
        }
        rows.push(row);
    }
    DataframeInput::Rows(rows)
}

fn near(got: f64, want: f64, label: &str) {
    assert!(
        (got - want).abs() < 1e-8,
        "{label}: expected {want}, got {got}"
    );
}

fn exit_reason_str(r: TradeExitReason) -> &'static str {
    match r {
        TradeExitReason::Signal => "signal",
        TradeExitReason::PartialExit => "partial_exit",
        TradeExitReason::TakeProfit => "take_profit",
        TradeExitReason::StopLoss => "stop_loss",
        TradeExitReason::TrailingStop => "trailing_stop",
        TradeExitReason::BreakevenStop => "breakeven_stop",
        TradeExitReason::Liquidation => "liquidation",
        TradeExitReason::HoldLimit => "hold_limit",
        TradeExitReason::Flip => "flip",
        TradeExitReason::EndOfData => "end_of_data",
    }
}

fn apply_fixture_options(opts: &mut BacktestOptions, raw: &Map<String, Value>) {
    if let Some(v) = raw.get("initialCash").and_then(Value::as_f64) {
        opts.initial_cash = v;
    }
    if let Some(v) = raw.get("sizePct").and_then(Value::as_f64) {
        opts.size_pct = v;
    }
    if let Some(v) = raw.get("leverage").and_then(Value::as_f64) {
        opts.leverage = v;
    }
    if let Some(v) = raw.get("leverageColumn").and_then(Value::as_str) {
        opts.leverage_column = Some(v.to_string());
    }
    if let Some(v) = raw.get("atrColumn").and_then(Value::as_str) {
        opts.atr_column = Some(v.to_string());
    }
    if let Some(v) = raw.get("stopLossAtr").and_then(Value::as_f64) {
        opts.stop_loss_atr = Some(v);
    }
    if let Some(v) = raw.get("stopLossPct").and_then(Value::as_f64) {
        opts.stop_loss_pct = Some(v);
    }
    if let Some(v) = raw.get("takeProfitPct").and_then(Value::as_f64) {
        opts.take_profit_pct = Some(v);
    }
    if let Some(v) = raw.get("trailingStopPct").and_then(Value::as_f64) {
        opts.trailing_stop_pct = Some(v);
    }
    if let Some(v) = raw.get("trailingStopAtr").and_then(Value::as_f64) {
        opts.trailing_stop_atr = Some(v);
    }
    if let Some(v) = raw.get("makerFeeBps").and_then(Value::as_f64) {
        opts.maker_fee_bps = Some(v);
    }
    if let Some(v) = raw.get("takerFeeBps").and_then(Value::as_f64) {
        opts.taker_fee_bps = Some(v);
    }
    if let Some(v) = raw.get("exitFeeTier").and_then(Value::as_str) {
        opts.exit_fee_tier = if v == "maker" {
            FeeTier::Maker
        } else {
            FeeTier::Taker
        };
    }
    if let Some(v) = raw.get("fundingRateBps").and_then(Value::as_f64) {
        opts.funding_rate_bps = v;
    }
    if let Some(v) = raw.get("fundingRateColumn").and_then(Value::as_str) {
        opts.funding_rate_column = Some(v.to_string());
    }
    if let Some(v) = raw.get("fundingPriceColumn").and_then(Value::as_str) {
        opts.funding_price_column = Some(v.to_string());
    }
    if let Some(v) = raw.get("fundingRateUnit").and_then(Value::as_str) {
        opts.funding_rate_unit = match v {
            "pct" => FundingRateUnit::Pct,
            "bps" => FundingRateUnit::Bps,
            _ => FundingRateUnit::Decimal,
        };
    }
    if let Some(v) = raw.get("holdBars").and_then(Value::as_u64) {
        opts.hold_bars = Some(v as usize);
    }
    if let Some(arr) = raw.get("takeProfitTargets") {
        let targets: Vec<TakeProfitTarget> = serde_json::from_value(arr.clone()).unwrap();
        opts.take_profit_targets = Some(targets);
    }
}

#[test]
fn shared_perp_replay_fixtures_match_exactly() {
    let raw = std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../fixtures/perp-replays.json"
    ))
    .expect("read fixtures/perp-replays.json");
    let fixtures: Vec<Value> = serde_json::from_str(&raw).expect("parse fixtures");
    assert_eq!(fixtures.len(), 16);

    for f in fixtures {
        let name = f["name"].as_str().unwrap();
        let bars = f["bars"].as_array().unwrap();
        let mut opts = BacktestOptions::new("TEST")
            .signal_column("sig")
            .fee_bps(0.0);
        if let Some(obj) = f["options"].as_object() {
            apply_fixture_options(&mut opts, obj);
        }
        let res = backtest_dataframe(&make_rows(bars), opts)
            .unwrap_or_else(|e| panic!("fixture `{name}` failed: {e}"));

        let exits = f["exits"].as_array().unwrap();
        assert_eq!(
            res.trades.len(),
            exits.len(),
            "fixture `{name}` trade count mismatch"
        );
        for (i, t) in res.trades.iter().enumerate() {
            let ex = exits[i].as_array().unwrap();
            assert_eq!(
                exit_reason_str(t.exit_reason),
                ex[0].as_str().unwrap(),
                "fixture `{name}` trade {i} exit_reason"
            );
            near(t.exit_price, ex[1].as_f64().unwrap(), &format!("{name} exit_price"));
            near(t.closed_pct, ex[2].as_f64().unwrap(), &format!("{name} closed_pct"));
        }

        let stats_json = serde_json::to_value(&res.stats).unwrap();
        for (k, want) in f["stats"].as_object().unwrap() {
            let got = stats_json
                .get(k)
                .and_then(Value::as_f64)
                .unwrap_or_else(|| panic!("fixture `{name}` missing stat `{k}`"));
            near(got, want.as_f64().unwrap(), &format!("{name} stat {k}"));
        }

        // Exact conservation checks across partial & full fills
        let sum_pnl: f64 = res.trades.iter().map(|t| t.pnl_usd).sum();
        let sum_fees: f64 = res.trades.iter().map(|t| t.fees_usd).sum();
        let sum_fund: f64 = res.trades.iter().map(|t| t.funding_usd).sum();
        near(sum_pnl, res.stats.pnl_usd, &format!("{name} sum pnl"));
        near(sum_fees, res.stats.total_fees_usd, &format!("{name} sum fees"));
        near(
            sum_fund,
            res.stats.total_funding_usd,
            &format!("{name} sum funding"),
        );
        assert_eq!(res.stats.win_rate, res.stats.win_rate_pct);
        assert_eq!(res.interval, "8h");
    }
}

#[test]
fn partial_exit_callback_funding_and_visual_exports() {
    let bars = vec![
        serde_json::json!({}),
        serde_json::json!({}),
        serde_json::json!({}),
        serde_json::json!({}),
    ];
    let res = backtest_dataframe(
        &make_rows(&bars),
        BacktestOptions::new("SOL-PERP")
            .leverage(10.0)
            .fee_bps(0.0)
            .funding_rate_bps(1.0)
            .strategy(|_, ctx| match ctx.index {
                0 => Some(SignalOrder::long().reason("Breakout")),
                1 => Some(SignalOrder::reduce(30.0).reason("TP1 hit")),
                2 => Some(SignalOrder::close()),
                _ => None,
            }),
    )
    .unwrap();

    assert_eq!(res.trades.len(), 2);
    near(res.trades[0].funding_usd, 3.0, "first partial funding");
    near(res.trades[1].funding_usd, 14.0, "second leg funding");
    near(res.stats.pnl_usd, -17.0, "net pnl");
    assert_eq!(res.trades[0].trigger_reason, "TP1 hit");

    let svg_16x9 = res.to_svg(BacktestCardOptions {
        format: BacktestCardFormat::Landscape16x9,
        theme: BacktestCardTheme::Dark,
    });
    assert!(svg_16x9.contains("<svg"));
    assert!(svg_16x9.contains("defiance.so"));
    assert!(svg_16x9.contains("SOL-PERP"));

    let svg_4x5 = res.to_svg(BacktestCardOptions {
        format: BacktestCardFormat::Portrait4x5,
        theme: BacktestCardTheme::Paper,
    });
    assert!(svg_4x5.contains("viewBox=\"0 0 720 900\""));

    let html = res.to_html(BacktestHtmlOptions {
        theme: BacktestCardTheme::Dark,
    });
    assert!(html.contains("<!doctype html>"));
    assert!(html.contains("TP1 hit"));
}

#[test]
fn close_fill_win_rate_and_walk_forward_folds() {
    let mut bars = Vec::new();
    for i in 0..100 {
        let sig = if i % 2 == 1 { 0 } else { 1 };
        let close = if i % 2 == 1 {
            if i < 34 {
                102.0
            } else {
                99.0
            }
        } else {
            100.0
        };
        bars.push(serde_json::json!({ "sig": sig, "close": close }));
    }
    let mut opts = BacktestOptions::new("PERP")
        .signal_column("sig")
        .fee_bps(0.0);
    opts.fill_on = FillOn::Close;
    let res = backtest_dataframe(&make_rows(&bars), opts).unwrap();
    assert_eq!(res.stats.closed_trades, 50);
    near(res.stats.win_rate.unwrap(), 34.0, "win_rate");
    assert_eq!(res.walk_forward_folds.len(), 4);
    assert!(res.to_svg(BacktestCardOptions::default()).contains(">34%</text>"));
}

#[test]
fn prompt_compiles_custom_columns_perps_partial_exits_and_derived_dips() {
    // 1. Custom dataframe columns + perp leverage + partial TP ladder + trailing stop + funding + maker/taker fees
    let bars = vec![
        serde_json::json!({ "open": 100.0, "high": 101.0, "low": 99.0, "close": 100.0, "score": 1.5 }),
        serde_json::json!({ "open": 100.0, "high": 103.5, "low": 99.5, "close": 102.0, "score": 0.4 }),
        serde_json::json!({ "open": 102.0, "high": 110.0, "low": 101.0, "close": 109.0, "score": 0.3 }),
        serde_json::json!({ "open": 109.0, "high": 109.5, "low": 106.0, "close": 107.0, "score": -0.2 }),
    ];
    let res = backtest_dataframe(
        &make_rows(&bars),
        BacktestOptions::new("SOL-PERP").prompt(
            "Long 10x when score > 1.0, scale out 30% at +3% move stop to breakeven, 30% at +6% activate trailing stop, trail remaining by 2%, 2 bps maker, 4 bps taker, 1 bps 8h funding",
        ),
    )
    .unwrap();
    let plan = res.compiled_prompt.as_ref().expect("compiled_prompt present");
    assert_eq!(plan.leverage, Some(10.0));
    assert_eq!(plan.maker_fee_bps, Some(2.0));
    assert_eq!(plan.taker_fee_bps, Some(4.0));
    assert_eq!(plan.funding_rate_bps, Some(1.0));
    assert_eq!(plan.take_profit_targets.len(), 2);
    assert_eq!(plan.trailing_stop_pct, Some(2.0));
    assert_eq!(res.stats.partial_exits, 2);
    assert_eq!(res.trades.len(), 3);
    assert_eq!(res.trades[2].exit_reason, TradeExitReason::TrailingStop);
    assert!(res.stats.return_pct > 50.0);

    // 2. Derived OHLCV dip prompt with hold duration ("Buy after a 5% drop and hold 16 hours")
    let dip_bars = vec![
        serde_json::json!({ "open": 100.0, "high": 100.0, "low": 100.0, "close": 100.0 }),
        serde_json::json!({ "open": 100.0, "high": 100.0, "low": 94.0, "close": 94.0 }),
        serde_json::json!({ "open": 94.0, "high": 98.0, "low": 94.0, "close": 97.0 }),
        serde_json::json!({ "open": 97.0, "high": 102.0, "low": 97.0, "close": 101.0 }),
        serde_json::json!({ "open": 101.0, "high": 102.0, "low": 100.0, "close": 101.0 }),
    ];
    let dip = backtest_dataframe(
        &make_rows(&dip_bars),
        BacktestOptions::new("ETH-PERP").prompt("Buy after a 5% drop and hold 16 hours, 0 bps fee"),
    )
    .unwrap();
    assert_eq!(dip.compiled_prompt.as_ref().unwrap().hold_bars, Some(2));
    assert_eq!(dip.trades.len(), 1);
    assert_eq!(dip.trades[0].exit_reason, TradeExitReason::HoldLimit);
    assert!(dip.stats.return_pct > 7.0);

    // 3. Unparseable prompt fails loud with helpful column hints
    let err = backtest_dataframe(
        &make_rows(&bars),
        BacktestOptions::new("SOL-PERP").prompt("do something cool"),
    )
    .unwrap_err();
    assert!(err.to_string().contains("score"));
}
