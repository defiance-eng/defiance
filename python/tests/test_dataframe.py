from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from pathlib import Path

from defiance_sdk import (
    backtest_dataframe,
    parse_dataframe,
    render_backtest_card_svg,
    render_backtest_report_html,
)


def _synthetic_rows(count: int = 60) -> list[dict]:
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    rows: list[dict] = []
    prev = 100.0
    for i in range(count):
        close = max(20.0, 100.0 + i * 0.25 + math.sin(i / 2.2) * 5.5)
        open_px = 100.0 if i == 0 else prev
        mom = close - open_px
        rows.append(
            {
                "ts": (start + timedelta(days=i)).isoformat().replace("+00:00", "Z"),
                "open": round(open_px, 2),
                "high": round(max(open_px, close) * 1.015, 2),
                "low": round(min(open_px, close) * 0.985, 2),
                "close": round(close, 2),
                "volume": 1000 + i * 15,
                "momentum": round(mom, 3),
                "signal": 1 if mom > 1.2 else (-1 if mom < -1.2 else 0),
            }
        )
        prev = close
    return rows


def test_parse_dataframe_formats() -> None:
    rows = _synthetic_rows(10)
    columnar = {k: [r[k] for r in rows] for k in rows[0]}
    csv_text = "ts,open,high,low,close,volume,momentum\n" + "\n".join(
        f"{r['ts']},{r['open']},{r['high']},{r['low']},{r['close']},{r['volume']},{r['momentum']}"
        for r in rows
    )

    class FakePandasFrame:
        def to_dict(self, orient: str = "dict") -> list[dict]:
            assert orient == "records"
            return rows

    a = parse_dataframe(rows)
    b = parse_dataframe(columnar)
    c = parse_dataframe(csv_text)
    d = parse_dataframe(FakePandasFrame())
    assert len(a) == len(b) == len(c) == len(d) == 10
    assert a[5].close == b[5].close == c[5].close == d[5].close


def test_backtest_dataframe_causal_and_visuals(tmp_path: Path) -> None:
    rows = _synthetic_rows(60)
    seen_max = 0

    def strat(bar, ctx):
        nonlocal seen_max
        assert len(ctx.history) == ctx.index + 1
        seen_max = max(seen_max, len(ctx.history))
        mom = float(bar.features.get("momentum") or 0)
        if ctx.position is None and mom > 1.2:
            return {"side": "long", "reason": "Momentum breakout"}
        if ctx.position is not None and mom < -1.2:
            return {"side": "close", "reason": "Momentum fade"}
        return None

    res = backtest_dataframe(
        rows,
        pair="NVDA",
        name="NVDA Custom Momentum",
        fee_bps=5,
        take_profit_pct=8,
        stop_loss_pct=4,
        strategy=strat,
        flow={"model_title": "Custom Ridge", "model_subtitle": "20d walk-forward"},
    )
    assert seen_max == 60
    assert res.stats.closed_trades >= 2
    assert len(res.walk_forward_folds) == 4
    assert res.trades[0].trigger_reason == "Momentum breakout"

    col_res = backtest_dataframe(rows, pair="SOL-PERP", signal_column="signal")
    assert any(t.side == "long" for t in col_res.trades)
    assert any(t.side == "short" for t in col_res.trades)

    rule_res = backtest_dataframe(
        rows,
        pair="BTC-PERP",
        rule={"column": "momentum", "operator": "cross_above", "threshold": 0.8, "exit_column": "momentum", "exit_operator": "cross_below", "exit_threshold": -0.8},
    )
    assert rule_res.stats.closed_trades >= 1

    svg16 = res.to_svg(format="16:9", theme="dark")
    svg45 = render_backtest_card_svg(res, format="4:5", theme="paper")
    html = render_backtest_report_html(res)
    assert 'viewBox="0 0 1200 675"' in svg16
    assert 'viewBox="0 0 720 900"' in svg45
    assert "·" not in svg16
    assert "Custom Ridge" in svg16
    assert html.startswith("<!DOCTYPE html>")
    assert "Download 2x PNG" in html

    out_svg = res.save_svg(tmp_path / "card.svg")
    out_html = res.save_html(tmp_path / "report.html")
    assert out_svg.read_text(encoding="utf-8").startswith("<svg")
    assert out_html.read_text(encoding="utf-8").startswith("<!DOCTYPE html>")


def test_leverage_partial_exits_dynamic_stops_funding_and_fee_tiers() -> None:
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    # 1. Leverage + leverage_column + win_rate alias + liquidation
    trend = [
        {"ts": (start + timedelta(days=i)).isoformat().replace("+00:00", "Z"), "open": px, "high": px + 1, "low": px - 0.5, "close": px, "lev": 10, "sig": 1 if i < 3 else 0}
        for i, px in enumerate([100.0, 100.0, 105.0, 110.0, 110.0])
    ]
    res_10x = backtest_dataframe(trend, pair="BTC-PERP", signal_column="sig", leverage_column="lev", fee_bps=0)
    assert abs(res_10x.stats.return_pct - 100.0) < 0.05
    assert res_10x.stats.avg_leverage == 10.0
    assert res_10x.stats.win_rate == res_10x.stats.win_rate_pct == 100.0

    crash = [
        {"ts": (start + timedelta(days=0)).isoformat().replace("+00:00", "Z"), "open": 100, "high": 101, "low": 99, "close": 100, "sig": 1},
        {"ts": (start + timedelta(days=1)).isoformat().replace("+00:00", "Z"), "open": 100, "high": 101, "low": 88, "close": 99, "sig": 1},
        {"ts": (start + timedelta(days=2)).isoformat().replace("+00:00", "Z"), "open": 99, "high": 104, "low": 98, "close": 104, "sig": 0},
    ]
    liq = backtest_dataframe(crash, pair="ETH-PERP", signal_column="sig", leverage=10, fee_bps=4)
    assert liq.stats.liquidations == 1
    assert liq.trades[0].exit_reason == "liquidation"
    assert liq.stats.end_equity == 0.0

    # 2. Partial exits (declarative TP1 30% + TP2 30% + trailing stop 40%) + maker/taker fees
    rows = [
        {"ts": (start + timedelta(hours=0)).isoformat().replace("+00:00", "Z"), "open": 100, "high": 101, "low": 99, "close": 100},
        {"ts": (start + timedelta(hours=1)).isoformat().replace("+00:00", "Z"), "open": 100, "high": 106, "low": 99.5, "close": 105},
        {"ts": (start + timedelta(hours=2)).isoformat().replace("+00:00", "Z"), "open": 105, "high": 112, "low": 104, "close": 111},
        {"ts": (start + timedelta(hours=3)).isoformat().replace("+00:00", "Z"), "open": 111, "high": 116, "low": 110, "close": 115},
        {"ts": (start + timedelta(hours=4)).isoformat().replace("+00:00", "Z"), "open": 115, "high": 116, "low": 107, "close": 108},
        {"ts": (start + timedelta(hours=5)).isoformat().replace("+00:00", "Z"), "open": 108, "high": 109, "low": 106, "close": 107},
    ]
    part = backtest_dataframe(
        rows,
        pair="SOL-PERP",
        leverage=2,
        maker_fee_bps=2,
        taker_fee_bps=4,
        take_profit_targets=[
            {"profit_pct": 5, "close_pct": 30, "of_initial": True, "move_stop_to_breakeven": True, "reason": "TP1 5%"},
            {"profit_pct": 10, "close_pct": 30, "of_initial": True, "reason": "TP2 10%"},
        ],
        trailing_stop_pct=5,
        strategy=lambda _b, ctx: {"side": "long", "order_type": "limit", "reason": "Limit entry"} if ctx.index == 0 else None,
    )
    assert len(part.trades) == 3
    assert part.stats.partial_exits == 2
    assert part.stats.completed_positions == 1
    assert part.trades[0].entry_fee_tier == "maker"
    assert part.trades[0].exit_fee_tier == "maker"
    assert part.trades[2].exit_reason == "trailing_stop"
    assert part.trades[2].exit_fee_tier == "taker"
    assert abs(sum(t.pnl_usd for t in part.trades) - part.stats.pnl_usd) < 0.01

    # 3. Funding rate cost over 8h intervals + imperative reduce
    f_bars = [
        {"ts": (start + timedelta(hours=8 * i)).isoformat().replace("+00:00", "Z"), "open": 100.0, "high": 101.0, "low": 99.0, "close": 100.0, "fr": 0.001}
        for i in range(12)
    ]
    f_res = backtest_dataframe(
        f_bars,
        pair="BTC-PERP",
        leverage=5,
        fee_bps=0,
        funding_rate_column="fr",
        funding_interval_hours=8,
        strategy=lambda _b, ctx: {"side": "long"} if ctx.index == 0 else ({"side": "reduce", "pct": 50, "reason": "Half off"} if ctx.index == 5 else ({"side": "close"} if ctx.index == 10 else None)),
    )
    assert f_res.stats.total_funding_usd > 0
    assert len(f_res.trades) == 2
    assert f_res.trades[0].is_partial is True
    assert abs(sum(t.pnl_usd for t in f_res.trades) - f_res.stats.pnl_usd) < 0.01


def test_prompt_compiles_custom_columns_perps_and_derived_dips():
    base = 1_767_225_600_000  # 2026-01-01T00:00:00Z
    bars = [
        {"ts": base + 0 * 8 * 3_600_000, "open": 100, "high": 101, "low": 99, "close": 100, "score": 1.5},
        {"ts": base + 1 * 8 * 3_600_000, "open": 100, "high": 103.5, "low": 99.5, "close": 102, "score": 0.4},
        {"ts": base + 2 * 8 * 3_600_000, "open": 102, "high": 110, "low": 101, "close": 109, "score": 0.3},
        {"ts": base + 3 * 8 * 3_600_000, "open": 109, "high": 109.5, "low": 106, "close": 107, "score": -0.2},
    ]
    res = backtest_dataframe(
        bars,
        pair="SOL-PERP",
        prompt="Long 10x when score > 1.0, scale out 30% at +3% move stop to breakeven, 30% at +6% activate trailing stop, trail remaining by 2%, 2 bps maker, 4 bps taker, 1 bps 8h funding",
    )
    assert res.compiled_prompt is not None
    assert res.compiled_prompt.leverage == 10.0
    assert res.compiled_prompt.maker_fee_bps == 2.0
    assert res.compiled_prompt.taker_fee_bps == 4.0
    assert res.compiled_prompt.funding_rate_bps == 1.0
    assert len(res.compiled_prompt.take_profit_targets) == 2
    assert res.stats.partial_exits == 2
    assert len(res.trades) == 3
    assert res.trades[2].exit_reason == "trailing_stop"
    assert res.stats.return_pct > 50.0

    dip = backtest_dataframe(
        [
            {"ts": base + 0 * 8 * 3_600_000, "open": 100, "high": 100, "low": 100, "close": 100},
            {"ts": base + 1 * 8 * 3_600_000, "open": 100, "high": 100, "low": 94, "close": 94},
            {"ts": base + 2 * 8 * 3_600_000, "open": 94, "high": 98, "low": 94, "close": 97},
            {"ts": base + 3 * 8 * 3_600_000, "open": 97, "high": 102, "low": 97, "close": 101},
            {"ts": base + 4 * 8 * 3_600_000, "open": 101, "high": 102, "low": 100, "close": 101},
        ],
        pair="ETH-PERP",
        prompt="Buy after a 5% drop and hold 16 hours, 0 bps fee",
    )
    assert dip.compiled_prompt is not None
    assert dip.compiled_prompt.hold_bars == 2
    assert dip.trades[0].exit_reason == "hold_limit"
    assert dip.stats.return_pct > 7.0
