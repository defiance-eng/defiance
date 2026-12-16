import json
import re
from pathlib import Path

import pytest

from defiance_sdk import backtest_dataframe, parse_dataframe


FIXTURES = json.loads((Path(__file__).parents[2] / "fixtures" / "perp-replays.json").read_text())


def snake(key):
    return re.sub(r"([A-Z])", r"_\1", key).lower()


def rows(bars):
    return [dict({"ts": 1767225600000 + i * 28800000, "open": 100, "close": 100}, **bar) for i, bar in enumerate(bars)]


@pytest.mark.parametrize("case", FIXTURES, ids=lambda case: case["name"])
def test_perp_replay(case):
    opts = {snake(k): v for k, v in case["options"].items()}
    res = backtest_dataframe(rows(case["bars"]), pair="TEST", signal_column="sig", fee_bps=0, **opts)
    assert len(res.trades) == len(case["exits"])
    for trade, (reason, price, percent) in zip(res.trades, case["exits"], strict=True):
        assert trade.exit_reason == reason
        assert trade.exit_price == pytest.approx(price)
        assert trade.closed_pct == pytest.approx(percent)
    for key, value in case["stats"].items():
        assert getattr(res.stats, snake(key)) == pytest.approx(value)
    assert sum(t.pnl_usd for t in res.trades) == pytest.approx(res.stats.pnl_usd)
    assert sum(t.fees_usd for t in res.trades) == pytest.approx(res.stats.total_fees_usd)
    assert sum(t.funding_usd for t in res.trades) == pytest.approx(res.stats.total_funding_usd)
    assert res.stats.win_rate == res.stats.win_rate_pct
    assert res.interval == "8h"


def test_partial_exit_funding():
    decisions = ["long", {"side": "reduce", "pct": 30, "reason": "TP1 hit"}, "close", None]
    res = backtest_dataframe(rows([{}, {}, {}, {}]), pair="PERP", leverage=10, fee_bps=0, funding_rate_bps=1,
                             strategy=lambda _, ctx: decisions[ctx.index])
    first, last = res.trades
    assert first.funding_usd == pytest.approx(3)
    assert last.funding_usd == pytest.approx(14)
    assert res.stats.pnl_usd == pytest.approx(-17)
    assert first.trigger_reason == "TP1 hit"


def test_updates_use_only_decision_atr_and_position_snapshots():
    seen = []

    def strategy(_, ctx):
        if ctx.index == 0:
            return "long"
        if ctx.index == 1:
            return {"side": "update", "trailing_stop_atr": 2, "trailing_activation_pct": 10}
        seen.append(ctx.position)
        if ctx.position:
            ctx.position.size_usd = 1  # changes the caller's snapshot only

    data = rows([{"atr": 1}, {"atr": 1}, {"low": 96, "atr": 1}, {"high": 111, "close": 110, "atr": 1},
                 {"open": 110, "low": 109, "close": 110, "atr": 8}])
    res = backtest_dataframe(data, pair="PERP", atr_column="atr", fee_bps=0, strategy=strategy)
    assert not seen[0].trailing_active
    assert seen[1].current_stop_price == 109
    assert res.trades[0].exit_reason == "trailing_stop"
    assert res.trades[0].exit_price == 109
    assert res.trades[0].size_usd == 10_000


def test_win_rate_card_and_serialization():
    from dataclasses import asdict

    data = rows([{"sig": 0 if i % 2 else 1, "close": (102 if i < 34 else 99) if i % 2 else 100} for i in range(100)])
    res = backtest_dataframe(data, pair="PERP", signal_column="sig", fill_on="close", fee_bps=0)
    assert res.stats.wins == 17 and res.stats.closed_trades == 50
    assert asdict(res.stats)["win_rate"] == res.stats.win_rate_pct == 34
    assert all(asdict(f)["win_rate"] == f.win_rate_pct for f in res.walk_forward_folds)
    assert ">34%</text>" in res.to_svg()
    assert 'Win rate</span><span class="kpi-v">34%' in res.to_html()
    empty = backtest_dataframe(data, pair="PERP", strategy=lambda *_: None)
    assert empty.stats.win_rate is empty.stats.position_win_rate_pct is None
    assert empty.walk_forward_folds[0].win_rate is None
    assert not re.search("NaN|Infinity", empty.to_html())


def test_position_average_leverage_and_fold_boundaries():
    import math

    data = rows([{"sig": 1, "lev": 10}, {"high": 106}, {"sig": 0}, {},
                 {"open": 90, "close": 90, "sig": 1, "lev": 2}, {}, {}, {}])
    res = backtest_dataframe(data, pair="PERP", signal_column="sig", leverage_column="lev", fill_on="close",
                             walk_forward_folds=2, fee_bps=3, take_profit_targets=[{"profit_pct": 5, "close_pct": 50}])
    assert res.stats.avg_leverage == 6 and res.stats.completed_positions == 2
    assert res.walk_forward_folds[1].max_drawdown_pct > 0
    for key in ("return_pct", "buy_hold_pct"):
        total = math.prod(1 + getattr(f, key) / 100 for f in res.walk_forward_folds)
        assert total == pytest.approx(1 + getattr(res.stats, key) / 100)


def test_invalid_inputs_do_not_silently_resize_or_exit():
    data = [{"ts": "2026-01-01T00:00:00", "sig": 1, "close": 100},
            {"ts": "2026-01-01 08:00:00", "sig": float("nan"), "close": 100},
            {"ts": "2026-01-01T16:00:00", "sig": None, "close": 90}]

    def run(frame=data, **opts):
        return backtest_dataframe(frame, pair="PERP", signal_column="sig", **opts)

    assert run().trades[0].exit_reason == "end_of_data"
    assert run().bars[1].ts == 1767254400000
    with pytest.raises(ValueError, match="uplicate"):
        run([data[0], data[0]])
    with pytest.raises(ValueError, match="OHLC"):
        run([data[0], dict(data[1], low=101)])
    with pytest.raises(ValueError, match="column"):
        run(funding_rate_column="missing")
    with pytest.raises(ValueError, match="funding rate"):
        run(rows([{"sig": 1}, {"fr": 1}, {}]), funding_rate_column="fr")
    with pytest.raises(ValueError, match="leverage"):
        run(rows([{"sig": 1}, {"lev": 10}, {}]), leverage_column="lev")
    with pytest.raises(ValueError, match="ATR"):
        run(stop_loss_atr=2)
    with pytest.raises(ValueError, match="exactly one"):
        run(strategy=lambda *_: None)
    with pytest.raises(ValueError, match="exit"):
        backtest_dataframe(data, pair="PERP", rule={"column": "close", "operator": ">", "threshold": 1, "exit_column": "close"})
    for bad in ({"leverage": 0}, {"leverage": 201}, {"fee_bps": float("nan")}, {"initial_cash": float("inf")},
                {"size_usd": -1}, {"size_pct": 0}, {"take_profit_targets": [{"close_pct": 100}]},
                {"take_profit_targets": [{"close_pct": 0, "price": 2}]}, {"atr_period": 1.5}):
        with pytest.raises(ValueError):
            run(**bad)
    with pytest.raises(ValueError, match="pct"):
        backtest_dataframe(data, pair="PERP", strategy=lambda _, c: "long" if c.index == 0 else {"side": "reduce", "pct": 0})

def test_parsed_bars_preserve_features_and_subminute_timestamps():
    from dataclasses import asdict

    source = [dict(ts=1, close=2, sig=1, lev=2), dict(ts=2, close=2), dict(ts=3, close=2.2)]
    opts = dict(pair="PERP", signal_column="sig", leverage_column="lev", fee_bps=0)
    bars = parse_dataframe(source)
    assert parse_dataframe(bars) == parse_dataframe([asdict(b) for b in bars]) == bars
    replay = backtest_dataframe(bars, **opts)
    assert replay.trades == backtest_dataframe(source, **opts).trades
    assert replay.stats.return_pct == pytest.approx(20)


PROMPTS = json.loads((Path(__file__).parents[2] / "fixtures" / "perp-prompts.json").read_text())


def test_prompt_replays_share_sizing_signal_clocks_and_costs():
    for case in PROMPTS["valid"]:
        result = backtest_dataframe(PROMPTS["rows"], pair="TEST", prompt=case["prompt"])
        for key, value in case["stats"].items():
            assert getattr(result.stats, snake(key)) == pytest.approx(value, abs=1e-8), case["prompt"]
    for prompt in PROMPTS["invalid"]:
        with pytest.raises(ValueError):
            backtest_dataframe(PROMPTS["rows"], pair="TEST", prompt=prompt)


def test_explicit_defaults_override_prompt_leverage_costs_funding_and_size():
    result = backtest_dataframe(
        PROMPTS["rows"], pair="TEST",
        prompt="Long when score > 1, leverage from lev, 1 bps 4h funding, 5 bps fees, size $500",
        leverage=1, fee_bps=0, funding_interval_hours=8, size_pct=100,
    )
    assert result.stats.pnl_usd == pytest.approx(500)


def test_invalid_callback_actions_never_become_implicit_holds_or_full_exits():
    for order in ("lonng", {"side": "reduce"}, {"side": "reduc", "pct": 30}):
        with pytest.raises(ValueError):
            backtest_dataframe(PROMPTS["rows"], pair="TEST", strategy=lambda _, ctx: order if ctx.index else "long")
    result = backtest_dataframe(rows([{"sig": True}, {"sig": False}, {"open": 101, "close": 101}]),
                                pair="TEST", signal_column="sig", fee_bps=0)
    assert result.stats.return_pct == pytest.approx(1)
