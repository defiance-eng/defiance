use defiance_ai::{
    backtest_dataframe, parse_dataframe, BacktestOptions, DataframeInput, SignalOrder,
    TakeProfitTarget,
};
use serde_json::json;

fn data() -> DataframeInput {
    DataframeInput::Csv("ts,open,close,sig,lev\n2026-01-01,100,100,1,\n2026-01-02,100,105,,5\n2026-01-03,105,110,,5".into())
}
fn opts() -> BacktestOptions {
    BacktestOptions::new("PERP")
        .signal_column("sig")
        .fee_bps(0.0)
}
#[test]
fn leverage_must_be_present_on_the_signal_row() {
    assert!(backtest_dataframe(&data(), opts().leverage_column("lev")).is_err());
    let mut o = BacktestOptions::new("PERP")
        .leverage_column("lev")
        .fee_bps(0.0);
    o.strategy = Some(Box::new(|_, ctx| {
        (ctx.index == 0).then(|| SignalOrder::long().leverage(10.0))
    }));
    let r = backtest_dataframe(&data(), o).unwrap();
    assert!((r.stats.return_pct - 100.).abs() < 1e-8);
}

#[test]
fn invalid_callback_does_not_close_or_allocate_the_whole_position() {
    for pct in [-1., 0., 101., f64::NAN, f64::INFINITY] {
        let opts = BacktestOptions::new("PERP").strategy(move |_, ctx| match ctx.index {
            0 => Some(SignalOrder::long()),
            1 => Some(SignalOrder::reduce(pct)),
            _ => None,
        });
        assert!(backtest_dataframe(&data(), opts).is_err(), "pct={pct}");
    }
}

#[test]
fn invalid_replay_parameters_are_rejected() {
    for (i, options) in [
        opts().size_usd(-50.),
        opts().size_pct(0.),
        opts().size_pct(101.),
        opts().fee_bps(f64::NAN),
        opts().slippage_bps(10_000.),
        opts().maker_fee_bps(-1.),
        opts().funding_interval_hours(0.),
        opts().funding_rate_bps(f64::INFINITY),
        opts().stop_loss_pct(-1.),
        opts().trailing_stop_atr(0.),
        opts().take_profit_targets(vec![TakeProfitTarget::profit_pct(1., 0.)]),
        opts().signal_column("missing"),
        opts().funding_price_column("missing"),
        opts().strategy(|_, _| None),
    ]
    .into_iter()
    .enumerate()
    {
        assert!(
            backtest_dataframe(&data(), options).is_err(),
            "invalid options #{i} accepted"
        );
    }
}

#[test]
fn reject_bad_fields_and_unknown_signals() {
    for bad in [
        json!({"low":102}),
        json!({"high":99}),
        json!({"open":0}),
        json!({"volume":-1}),
        json!({"open":"bad"}),
        json!({"ts":1e30}),
    ] {
        let mut first = json!({"ts":1,"close":100});
        first
            .as_object_mut()
            .unwrap()
            .extend(bad.as_object().unwrap().clone());
        assert!(
            parse_dataframe(&DataframeInput::Json(json!([first,{"ts":2,"close":100}]))).is_err(),
            "{bad}"
        );
    }
    let invalid = DataframeInput::Csv("ts,close,sig\n1,100,lng\n2,110,close".into());
    assert!(backtest_dataframe(&invalid, opts()).is_err());
}

#[test]
fn nearest_profit_target_is_reported_to_the_strategy() {
    let o = BacktestOptions::new("PERP")
        .take_profit_pct(12.0)
        .take_profit_targets(vec![TakeProfitTarget::profit_pct(8., 30.)])
        .strategy(|_, ctx| {
            if ctx.index == 1 {
                assert!(
                    (ctx.position.unwrap().current_take_profit_price.unwrap() - 108.).abs() < 1e-8
                );
            }
            (ctx.index == 0).then(SignalOrder::long)
        });
    backtest_dataframe(&data(), o).unwrap();
}

#[test]
fn represent_subminute_times_and_exact_timestamps() {
    let input = DataframeInput::Csv(
        "ts,close,sig\n2026-01-01 13:26:00,2,1\n2026-01-01 13:26:15,2,0\n2026-01-01 13:26:30,3,"
            .into(),
    );
    let r = backtest_dataframe(&input, opts()).unwrap();
    assert_eq!(r.interval, "15s");
    assert_eq!(r.trades[0].entry_iso, "2026-01-01T13:26:15.000Z");
    assert_eq!(r.stats.profit_factor, None);
    let report = r.to_html(Default::default());
    assert!(report.contains("Funding P&amp;L</label><strong>$0.00"));
    assert!(!report.contains("-0.0000</td>"));
}

fn prompts() -> serde_json::Value {
    serde_json::from_str(include_str!("../../fixtures/perp-prompts.json")).unwrap()
}

#[test]
fn shared_prompts_preserve_sizing_signal_clocks_and_actual_costs() {
    let fixtures = prompts();
    let data = DataframeInput::Json(fixtures["rows"].clone());
    for case in fixtures["valid"].as_array().unwrap() {
        let prompt = case["prompt"].as_str().unwrap();
        let result =
            backtest_dataframe(&data, BacktestOptions::new("TEST").prompt(prompt)).unwrap();
        let stats = serde_json::to_value(&result.stats).unwrap();
        for (key, expected) in case["stats"].as_object().unwrap() {
            assert!(
                (stats[key].as_f64().unwrap() - expected.as_f64().unwrap()).abs() < 1e-8,
                "{prompt} {key} {} expected {expected}",
                stats[key]
            );
        }
    }
    for invalid in fixtures["invalid"].as_array().unwrap() {
        let prompt = invalid.as_str().unwrap();
        assert!(
            backtest_dataframe(&data, BacktestOptions::new("TEST").prompt(prompt)).is_err(),
            "{prompt}"
        );
    }
}

#[test]
fn explicit_defaults_override_prompt_leverage_costs_funding_and_size() {
    let input = DataframeInput::Json(prompts()["rows"].clone());
    let options = BacktestOptions::new("TEST")
        .prompt("Long when score > 1, leverage from lev, 1 bps 4h funding, 5 bps fees, size $500")
        .leverage(1.)
        .fee_bps(0.)
        .funding_interval_hours(8.)
        .size_pct(100.);
    let result = backtest_dataframe(&input, options).unwrap();
    assert!((result.stats.pnl_usd - 500.).abs() < 1e-8);
}

#[test]
fn exits_read_their_own_column_even_when_the_entry_feature_is_absent() {
    use defiance_ai::{DataframeRuleSpec, RuleOperator};
    let input = DataframeInput::Json(json!([
        {"ts":1,"open":100,"close":100,"enter":1,"sig":true},
        {"ts":2,"open":100,"close":100,"exit":1,"sig":false},
        {"ts":3,"open":101,"close":101},
        {"ts":4,"open":105,"close":105}
    ]));
    let rule = DataframeRuleSpec::new("enter", RuleOperator::Gt, 0.).exit_when(
        "exit",
        RuleOperator::Gt,
        0.,
    );
    let opts = |rule| BacktestOptions::new("TEST").rule(rule).fee_bps(0.);
    for options in [
        opts(rule.clone()),
        BacktestOptions::new("TEST")
            .signal_column("sig")
            .fee_bps(0.),
    ] {
        let result = backtest_dataframe(&input, options).unwrap();
        assert!((result.stats.return_pct - 1.).abs() < 1e-8);
    }
    assert!(backtest_dataframe(
        &input,
        opts(rule.exit_when("missing", RuleOperator::Gt, 0.))
    )
    .is_err());
}

#[test]
fn callback_ladder_uses_initial_percentages_and_reconciles_the_last_leg() {
    use defiance_ai::{BacktestHtmlOptions, FeeTier};
    let input = DataframeInput::Json(prompts()["rows"].clone());
    let result = backtest_dataframe(
        &input,
        BacktestOptions::new("TEST")
            .leverage_column("lev")
            .fee_bps(0.)
            .funding_rate_column("fr")
            .funding_interval_hours(4.)
            .maintenance_margin_pct(0.5)
            .enable_liquidation(true)
            .allow_flip(false)
            .strategy(|_, ctx| match ctx.index {
                0 => Some(
                    SignalOrder::long()
                        .size_usd(1_000.)
                        .stop_loss_pct(4.)
                        .fee_tier(FeeTier::Maker),
                ),
                1 | 2 => Some(SignalOrder::reduce_initial(30.).reason("scale <out>")),
                4 => Some(SignalOrder::close()),
                _ => None,
            }),
    )
    .unwrap();
    assert_eq!(result.leverage_column.as_deref(), Some("lev"));
    assert_eq!(result.funding_rate_column.as_deref(), Some("fr"));
    assert_eq!(result.trades.len(), 3);
    for (t, pct) in result.trades.iter().zip([30., 30., 40.]) {
        assert_eq!(t.position_id, result.trades[0].position_id);
        assert!((t.closed_pct - pct).abs() < 1e-8);
    }
    // 40 remaining units at $104, paying 2 bps.
    assert!((result.stats.total_funding_usd - 0.832).abs() < 1e-8);
    assert!((result.stats.pnl_usd - 269.168).abs() < 1e-8);
    let html = result.to_html(BacktestHtmlOptions::default());
    assert!(html.contains("40.00%</td>"));
    assert!(html.contains("scale &lt;out&gt;"));
    assert!(html.contains("-0.8320</td>"));
}
