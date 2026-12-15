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
