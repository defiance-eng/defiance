"""Local causal dataframe backtester for arbitrary pairs, OHLCV bars, and custom signals.

Accepts pandas DataFrames, Polars DataFrames, lists of dicts, columnar dicts, or CSV strings
with zero extra runtime dependencies.
"""
from __future__ import annotations

import csv
import io
import math
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Literal, Mapping, Sequence

from .dataframe_visuals import render_backtest_card_svg, render_backtest_report_html

TradeSide = Literal["long", "short"]
RuleOperator = Literal[">", ">=", "<", "<=", "cross_above", "cross_below"]
FillTiming = Literal["next_open", "close"]

_TS_KEYS = ("ts", "timestamp", "time", "date", "datetime", "t")
_STD_KEYS = set(_TS_KEYS) | {"open", "high", "low", "close", "volume", "o", "h", "l", "c", "v"}


@dataclass(frozen=True)
class DataframeBar:
    ts: int
    iso: str
    open: float
    high: float
    low: float
    close: float
    volume: float
    features: dict[str, Any] = field(default_factory=dict)


@dataclass
class OpenPositionState:
    side: TradeSide
    entry_ts: int
    entry_iso: str
    entry_index: int
    entry_price: float
    size_usd: float
    notional_usd: float
    leverage: float
    take_profit_pct: float | None = None
    stop_loss_pct: float | None = None
    hold_bars: int | None = None
    reason: str | None = None


@dataclass(frozen=True)
class StrategyContext:
    index: int
    history: tuple[DataframeBar, ...]
    position: OpenPositionState | None
    equity: float
    cash: float
    bars_in_position: int
    unrealized_pct: float


@dataclass(frozen=True)
class DataframeTrade:
    id: int
    side: TradeSide
    entry_ts: int
    entry_iso: str
    exit_ts: int
    exit_iso: str
    entry_price: float
    exit_price: float
    size_usd: float
    notional_usd: float
    leverage: float
    pnl_usd: float
    return_pct: float
    fees_usd: float
    hold_bars: int
    exit_reason: str
    trigger_reason: str


@dataclass(frozen=True)
class WalkForwardFold:
    fold: int
    from_iso: str
    through_iso: str
    bars: int
    return_pct: float
    buy_hold_pct: float
    max_drawdown_pct: float
    sharpe: float | None
    trades: int
    win_rate_pct: float | None


@dataclass(frozen=True)
class DataframeBacktestStats:
    initial_cash: float
    end_equity: float
    pnl_usd: float
    return_pct: float
    buy_hold_equity: float
    buy_hold_pct: float
    alpha_pct: float
    max_drawdown_pct: float
    sharpe: float | None
    sortino: float | None
    calmar: float | None
    profit_factor: float | None
    closed_trades: int
    wins: int
    losses: int
    win_rate_pct: float | None
    avg_win_pct: float | None
    avg_loss_pct: float | None
    avg_hold_bars: float | None
    total_fees_usd: float


@dataclass
class DataframeBacktestResult:
    pair: str
    name: str
    description: str
    interval: str
    from_iso: str
    through_iso: str
    bars_count: int
    fee_bps: float
    slippage_bps: float
    fill_on: FillTiming
    stats: DataframeBacktestStats
    equity_curve: list[tuple[str, float]]
    benchmark_curve: list[tuple[str, float]]
    drawdown_curve: list[tuple[str, float]]
    bars: list[DataframeBar]
    trades: list[DataframeTrade]
    walk_forward_folds: list[WalkForwardFold]
    flow: dict[str, str]

    def to_svg(
        self,
        *,
        format: Literal["16:9", "4:5"] = "16:9",
        theme: Literal["dark", "paper"] = "dark",
        show_benchmark: bool = True,
        status_label: str = "Custom replay",
    ) -> str:
        return render_backtest_card_svg(
            self,
            format=format,
            theme=theme,
            show_benchmark=show_benchmark,
            status_label=status_label,
        )

    def to_html(
        self,
        *,
        theme: Literal["dark", "paper"] = "dark",
        title: str | None = None,
    ) -> str:
        return render_backtest_report_html(self, theme=theme, title=title)

    def save_svg(self, path: str | Path, **kwargs: Any) -> Path:
        out = Path(path)
        out.write_text(self.to_svg(**kwargs), encoding="utf-8")
        return out

    def save_html(self, path: str | Path, **kwargs: Any) -> Path:
        out = Path(path)
        out.write_text(self.to_html(**kwargs), encoding="utf-8")
        return out


def _to_float(val: Any) -> float | None:
    if isinstance(val, bool) or val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val) if math.isfinite(val) else None
    if isinstance(val, str):
        s = val.strip()
        if not s:
            return None
        try:
            n = float(s)
            return n if math.isfinite(n) else None
        except ValueError:
            return None
    return None


def _parse_ts_ms(raw: Any, idx: int) -> int:
    if isinstance(raw, (int, float)) and not isinstance(raw, bool) and math.isfinite(raw):
        return int(round(raw * 1000)) if abs(raw) < 1e11 else int(round(raw))
    if isinstance(raw, datetime):
        dt = raw if raw.tzinfo is not None else raw.replace(tzinfo=timezone.utc)
        return int(round(dt.timestamp() * 1000))
    if hasattr(raw, "timestamp") and callable(raw.timestamp):
        return int(round(float(raw.timestamp()) * 1000))
    if isinstance(raw, str):
        s = raw.strip()
        try:
            n = float(s)
            if math.isfinite(n):
                return int(round(n * 1000)) if abs(n) < 1e11 else int(round(n))
        except ValueError:
            pass
        try:
            dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return int(round(dt.timestamp() * 1000))
        except ValueError:
            pass
    raise ValueError(f"Row {idx}: invalid or missing timestamp ({raw!r})")


def _normalize_rows(data: Any) -> list[dict[str, Any]]:
    if isinstance(data, str):
        reader = csv.DictReader(io.StringIO(data.strip()))
        rows: list[dict[str, Any]] = []
        for raw_row in reader:
            clean: dict[str, Any] = {}
            for k, v in raw_row.items():
                if k is None:
                    continue
                val = (v or "").strip()
                if val == "":
                    clean[k] = None
                elif val.lower() in ("true", "false"):
                    clean[k] = val.lower() == "true"
                elif k.lower() not in _TS_KEYS:
                    num = _to_float(val)
                    clean[k] = num if num is not None else val
                else:
                    clean[k] = val
            rows.append(clean)
        return rows
    # Polars DataFrame duck-typing
    if hasattr(data, "to_dicts") and callable(data.to_dicts):
        return list(data.to_dicts())
    # Pandas DataFrame duck-typing
    if hasattr(data, "to_dict") and callable(data.to_dict):
        try:
            return list(data.to_dict("records"))
        except TypeError:
            pass
    if isinstance(data, Mapping):
        cols = list(data.items())
        if not cols:
            raise ValueError("Columnar dataframe has no columns.")
        n = len(cols[0][1])
        for col, vals in cols:
            if len(vals) != n:
                raise ValueError(f"Column {col!r} length {len(vals)} does not match {n}.")
        return [{col: vals[i] for col, vals in cols} for i in range(n)]
    if isinstance(data, Sequence):
        return [dict(r) for r in data]
    raise TypeError("Unsupported dataframe input: pass a DataFrame, list of dicts, columnar dict, or CSV string.")


def parse_dataframe(data: Any) -> list[DataframeBar]:
    """Normalize a DataFrame, list of dicts, columnar dict, or CSV string into ascending OHLCV bars."""
    raw_rows = _normalize_rows(data)
    if len(raw_rows) < 2:
        raise ValueError("Dataframe must contain at least 2 bars.")

    bars: list[DataframeBar] = []
    for idx, row in enumerate(raw_rows):
        lower = {str(k).lower(): v for k, v in row.items()}
        ts_raw = next((lower[k] for k in _TS_KEYS if k in lower), None)
        ts = _parse_ts_ms(ts_raw, idx)
        close = _to_float(lower.get("close", lower.get("c")))
        if close is None or close <= 0:
            raise ValueError(f"Row {idx}: close price must be positive and finite.")
        open_px = _to_float(lower.get("open", lower.get("o"))) or close
        raw_high = _to_float(lower.get("high", lower.get("h")))
        raw_low = _to_float(lower.get("low", lower.get("l")))
        high = max(raw_high if raw_high is not None else close, open_px, close)
        low = min(raw_low if raw_low is not None else close, open_px, close)
        volume = max(0.0, _to_float(lower.get("volume", lower.get("v"))) or 0.0)
        features = {str(k): v for k, v in row.items() if str(k).lower() not in _STD_KEYS}
        iso = datetime.fromtimestamp(ts / 1000.0, tz=timezone.utc).isoformat().replace("+00:00", "Z")
        bars.append(DataframeBar(ts=ts, iso=iso, open=open_px, high=high, low=low, close=close, volume=volume, features=features))

    bars.sort(key=lambda b: b.ts)
    return bars


def _detect_interval(bars: Sequence[DataframeBar]) -> tuple[str, float]:
    diffs = sorted(bars[i].ts - bars[i - 1].ts for i in range(1, min(len(bars), 64)) if bars[i].ts > bars[i - 1].ts)
    if not diffs:
        return "1d", 365.0
    median_ms = diffs[len(diffs) // 2]
    mins = median_ms / 60_000.0
    bars_per_year = max(1.0, (365.25 * 86_400_000.0) / median_ms)
    if mins <= 1.5:
        return "1m", bars_per_year
    if mins <= 7:
        return "5m", bars_per_year
    if mins <= 20:
        return "15m", bars_per_year
    if mins <= 40:
        return "30m", bars_per_year
    if mins <= 90:
        return "1h", bars_per_year
    if mins <= 300:
        return "4h", bars_per_year
    if mins <= 1800:
        return "1d", 365.0
    return "1w", 52.0


def _read_col(bar: DataframeBar, col: str) -> float | None:
    low = col.lower()
    if low in ("close", "c"):
        return bar.close
    if low in ("open", "o"):
        return bar.open
    if low in ("high", "h"):
        return bar.high
    if low in ("low", "l"):
        return bar.low
    if low in ("volume", "v"):
        return bar.volume
    return _to_float(bar.features.get(col))


def _eval_op(prev: float | None, cur: float | None, op: str, threshold: float) -> bool:
    if cur is None:
        return False
    if op == ">":
        return cur > threshold
    if op == ">=":
        return cur >= threshold
    if op == "<":
        return cur < threshold
    if op == "<=":
        return cur <= threshold
    if op == "cross_above":
        return prev is not None and prev <= threshold and cur > threshold
    if op == "cross_below":
        return prev is not None and prev >= threshold and cur < threshold
    raise ValueError(f"Unsupported rule operator: {op!r}")


def _normalize_signal(action: Any) -> dict[str, Any] | None:
    if action is None:
        return None
    if isinstance(action, str):
        s = action.strip().lower()
        if s in ("buy", "long"):
            return {"side": "long"}
        if s in ("sell", "short"):
            return {"side": "short"}
        if s in ("close", "flat"):
            return {"side": "close"}
        return None
    if isinstance(action, Mapping):
        side = str(action.get("side", "")).strip().lower()
        if side in ("buy", "long"):
            return {**action, "side": "long"}
        if side in ("sell", "short"):
            return {**action, "side": "short"}
        if side in ("close", "flat"):
            return {**action, "side": "close"}
    return None


def _sharpe_sortino(eq: Sequence[tuple[str, float]], bars_per_year: float) -> tuple[float | None, float | None]:
    if len(eq) < 4:
        return None, None
    rets = [(eq[i][1] - eq[i - 1][1]) / eq[i - 1][1] for i in range(1, len(eq)) if eq[i - 1][1] > 0]
    if len(rets) < 3:
        return None, None
    mean = sum(rets) / len(rets)
    var = sum((r - mean) ** 2 for r in rets) / max(1, len(rets) - 1)
    std = math.sqrt(var)
    down_var = sum(r * r for r in rets if r < 0) / len(rets)
    down_std = math.sqrt(down_var)
    ann = math.sqrt(bars_per_year)
    return (mean / std) * ann if std > 1e-12 else None, (mean / down_std) * ann if down_std > 1e-12 else None


def backtest_dataframe(
    dataframe: Any,
    *,
    pair: str,
    strategy: Callable[[DataframeBar, StrategyContext], Any] | None = None,
    signal_column: str | None = None,
    rule: Mapping[str, Any] | None = None,
    name: str | None = None,
    description: str | None = None,
    initial_cash: float = 10_000.0,
    size_pct: float = 100.0,
    leverage: float = 1.0,
    fee_bps: float = 5.0,
    slippage_bps: float = 0.0,
    take_profit_pct: float | None = None,
    stop_loss_pct: float | None = None,
    hold_bars: int | None = None,
    fill_on: FillTiming = "next_open",
    allow_flip: bool = True,
    walk_forward_folds: int | None = None,
    flow: Mapping[str, str] | None = None,
    interval: str | None = None,
) -> DataframeBacktestResult:
    """Run a strictly causal backtest on a custom dataframe and return metrics + Defiance visual exporters."""
    bars = parse_dataframe(dataframe)
    if initial_cash <= 0:
        raise ValueError("initial_cash must be positive.")
    default_size_pct = min(100.0, max(1.0, float(size_pct)))
    default_leverage = max(0.1, float(leverage))
    fee_bps = max(0.0, float(fee_bps))
    slippage_bps = max(0.0, float(slippage_bps))
    detected_iv, bars_per_year = _detect_interval(bars)
    iv = interval or detected_iv

    if strategy is not None:
        strat_fn = strategy
        strat_title = "Custom signal"
        strat_sub = "Callback strategy"
    elif signal_column is not None:
        col = signal_column

        def _col_fn(bar: DataframeBar, _ctx: StrategyContext) -> Any:
            raw = bar.features.get(col)
            if isinstance(raw, (int, float)) and not isinstance(raw, bool):
                if raw > 0:
                    return {"side": "long", "reason": f"{col} = {raw}"}
                if raw < 0:
                    return {"side": "short", "reason": f"{col} = {raw}"}
                return {"side": "close", "reason": f"{col} = 0"}
            if isinstance(raw, str):
                s = raw.strip().lower()
                if s in ("buy", "long", "1"):
                    return {"side": "long", "reason": f"{col} = {raw}"}
                if s in ("sell", "short", "-1"):
                    return {"side": "short", "reason": f"{col} = {raw}"}
                if s in ("close", "flat", "exit", "0"):
                    return {"side": "close", "reason": f"{col} = {raw}"}
            return None

        strat_fn = _col_fn
        strat_title = f"{col} signal"
        strat_sub = "Precomputed column"
    elif rule is not None:
        col = str(rule["column"])
        op = str(rule["operator"])
        thr = float(rule["threshold"])
        entry_side: TradeSide = "short" if str(rule.get("side", "long")).lower() == "short" else "long"
        op_label = "crosses above" if op == "cross_above" else "crosses below" if op == "cross_below" else op

        def _rule_fn(bar: DataframeBar, ctx: StrategyContext) -> Any:
            prev = ctx.history[-2] if len(ctx.history) >= 2 else None
            if ctx.position and rule.get("exit_column") and rule.get("exit_operator") is not None and rule.get("exit_threshold") is not None:
                ex_col = str(rule["exit_column"])
                if _eval_op(_read_col(prev, ex_col) if prev else None, _read_col(bar, ex_col), str(rule["exit_operator"]), float(rule["exit_threshold"])):
                    return {"side": "close", "reason": f"{ex_col} {rule['exit_operator']} {rule['exit_threshold']}"}
            if _eval_op(_read_col(prev, col) if prev else None, _read_col(bar, col), op, thr):
                return {
                    "side": entry_side,
                    "size_pct": rule.get("size_pct"),
                    "leverage": rule.get("leverage"),
                    "take_profit_pct": rule.get("take_profit_pct"),
                    "stop_loss_pct": rule.get("stop_loss_pct"),
                    "hold_bars": rule.get("hold_bars"),
                    "reason": rule.get("reason") or f"{col} {op_label} {thr}",
                }
            return None

        strat_fn = _rule_fn
        strat_title = f"{col} {op_label} {thr}"
        strat_sub = "Long entry rule" if entry_side == "long" else "Short entry rule"
    else:
        raise ValueError("Provide one of strategy, signal_column, or rule.")

    cash = float(initial_cash)
    position: OpenPositionState | None = None
    pending: dict[str, Any] | None = None
    total_fees = 0.0
    next_id = 1
    trades: list[DataframeTrade] = []
    equity_curve: list[tuple[str, float]] = []
    benchmark_curve: list[tuple[str, float]] = []
    first_close = bars[0].close

    def exec_px(raw_px: float, side: TradeSide, is_entry: bool) -> float:
        d = 1.0 if (side == "long" and is_entry) or (side == "short" and not is_entry) else -1.0
        return raw_px * (1.0 + d * (slippage_bps / 10_000.0))

    def close_pos(bar: DataframeBar, idx: int, raw_exit: float, reason: str) -> None:
        nonlocal cash, position, total_fees, next_id
        if position is None:
            return
        epx = exec_px(raw_exit, position.side, False)
        d = 1.0 if position.side == "long" else -1.0
        gross_ret = ((epx - position.entry_price) / position.entry_price) * d
        gross_pnl = position.notional_usd * gross_ret
        exit_notional = max(0.0, position.notional_usd + gross_pnl)
        entry_fee = position.notional_usd * (fee_bps / 10_000.0)
        exit_fee = exit_notional * (fee_bps / 10_000.0)
        cash = max(0.0, cash + position.size_usd + gross_pnl - exit_fee)
        total_fees += exit_fee
        tot_fee = entry_fee + exit_fee
        net_pnl = gross_pnl - tot_fee
        ret_pct = (net_pnl / position.size_usd) * 100.0 if position.size_usd > 0 else 0.0
        trades.append(
            DataframeTrade(
                id=next_id,
                side=position.side,
                entry_ts=position.entry_ts,
                entry_iso=position.entry_iso,
                exit_ts=bar.ts,
                exit_iso=bar.iso,
                entry_price=position.entry_price,
                exit_price=epx,
                size_usd=position.size_usd,
                notional_usd=position.notional_usd,
                leverage=position.leverage,
                pnl_usd=net_pnl,
                return_pct=ret_pct,
                fees_usd=tot_fee,
                hold_bars=max(1, idx - position.entry_index),
                exit_reason=reason,
                trigger_reason=position.reason or strat_title,
            )
        )
        next_id += 1
        position = None

    def open_pos(bar: DataframeBar, idx: int, raw_entry: float, order: Mapping[str, Any]) -> None:
        nonlocal cash, position, total_fees
        side = order["side"]
        if side not in ("long", "short") or cash <= 0:
            return
        spct = min(100.0, max(1.0, float(order.get("size_pct") or default_size_pct)))
        lev = max(0.1, float(order.get("leverage") or default_leverage))
        epx = exec_px(raw_entry, side, True)
        alloc = cash * (spct / 100.0)
        notional = alloc * lev
        efee = notional * (fee_bps / 10_000.0)
        if alloc <= efee:
            return
        sz = alloc - efee
        cash -= alloc
        total_fees += efee
        position = OpenPositionState(
            side=side,
            entry_ts=bar.ts,
            entry_iso=bar.iso,
            entry_index=idx,
            entry_price=epx,
            size_usd=sz,
            notional_usd=sz * lev,
            leverage=lev,
            take_profit_pct=order.get("take_profit_pct", take_profit_pct),
            stop_loss_pct=order.get("stop_loss_pct", stop_loss_pct),
            hold_bars=order.get("hold_bars", hold_bars),
            reason=order.get("reason"),
        )

    def mark_eq(px: float) -> float:
        if position is None:
            return cash
        d = 1.0 if position.side == "long" else -1.0
        unr = position.notional_usd * (((px - position.entry_price) / position.entry_price) * d)
        return max(0.0, cash + position.size_usd + unr)

    def exec_order(bar: DataframeBar, idx: int, px: float, order: Mapping[str, Any]) -> None:
        if order["side"] == "close":
            if position is not None:
                close_pos(bar, idx, px, "signal")
            return
        if position is not None:
            if position.side == order["side"] or not allow_flip:
                return
            close_pos(bar, idx, px, "flip")
        open_pos(bar, idx, px, order)

    for i, bar in enumerate(bars):
        if pending is not None and fill_on == "next_open":
            exec_order(bar, i, bar.open, pending)
            pending = None

        if position is not None:
            sl = position.stop_loss_pct
            tp = position.take_profit_pct
            hit: tuple[float, str] | None = None
            if position.side == "long":
                sl_px = position.entry_price * (1.0 - sl / 100.0) if sl and sl > 0 else None
                tp_px = position.entry_price * (1.0 + tp / 100.0) if tp and tp > 0 else None
                if sl_px is not None and bar.low <= sl_px:
                    hit = (min(bar.open, sl_px), "stop_loss")
                elif tp_px is not None and bar.high >= tp_px:
                    hit = (max(bar.open, tp_px), "take_profit")
            else:
                sl_px = position.entry_price * (1.0 + sl / 100.0) if sl and sl > 0 else None
                tp_px = position.entry_price * (1.0 - tp / 100.0) if tp and tp > 0 else None
                if sl_px is not None and bar.high >= sl_px:
                    hit = (max(bar.open, sl_px), "stop_loss")
                elif tp_px is not None and bar.low <= tp_px:
                    hit = (min(bar.open, tp_px), "take_profit")
            if hit is not None:
                close_pos(bar, i, hit[0], hit[1])
            elif position.hold_bars and position.hold_bars > 0 and i - position.entry_index >= position.hold_bars:
                close_pos(bar, i, bar.close, "hold_limit")

        unr_pct = (
            ((bar.close - position.entry_price) / position.entry_price) * (1.0 if position.side == "long" else -1.0) * position.leverage * 100.0
            if position is not None
            else 0.0
        )
        ctx = StrategyContext(
            index=i,
            history=tuple(bars[: i + 1]),
            position=position,
            equity=mark_eq(bar.close),
            cash=cash,
            bars_in_position=(i - position.entry_index) if position is not None else 0,
            unrealized_pct=unr_pct,
        )
        sig = _normalize_signal(strat_fn(bar, ctx))
        if sig is not None:
            if fill_on == "close":
                exec_order(bar, i, bar.close, sig)
            elif i < len(bars) - 1:
                pending = sig

        equity_curve.append((bar.iso, mark_eq(bar.close)))
        benchmark_curve.append((bar.iso, initial_cash * (bar.close / first_close)))

    if position is not None:
        close_pos(bars[-1], len(bars) - 1, bars[-1].close, "end_of_data")
        equity_curve[-1] = (bars[-1].iso, cash)

    end_eq = equity_curve[-1][1]
    bh_eq = benchmark_curve[-1][1]
    pnl_usd = end_eq - initial_cash
    ret_pct = (pnl_usd / initial_cash) * 100.0
    bh_pct = ((bh_eq - initial_cash) / initial_cash) * 100.0
    peak = initial_cash
    max_dd = 0.0
    dd_curve: list[tuple[str, float]] = []
    for iso, eq in equity_curve:
        if eq > peak:
            peak = eq
        dd = ((peak - eq) / peak) * 100.0 if peak > 0 else 0.0
        max_dd = max(max_dd, dd)
        dd_curve.append((iso, dd))

    sharpe, sortino = _sharpe_sortino(equity_curve, bars_per_year)
    wins_list = [t for t in trades if t.pnl_usd > 0]
    loss_list = [t for t in trades if t.pnl_usd <= 0]
    gross_win = sum(t.pnl_usd for t in wins_list)
    gross_loss = abs(sum(t.pnl_usd for t in loss_list))
    pf = None if not trades else (gross_win / gross_loss if gross_loss > 0 else (99.99 if gross_win > 0 else 0.0))
    span_years = max(1.0 / 365.0, (bars[-1].ts - bars[0].ts) / (365.25 * 86_400_000.0))
    calmar = (ret_pct / span_years) / max_dd if max_dd > 0.01 else None

    stats = DataframeBacktestStats(
        initial_cash=initial_cash,
        end_equity=end_eq,
        pnl_usd=pnl_usd,
        return_pct=ret_pct,
        buy_hold_equity=bh_eq,
        buy_hold_pct=bh_pct,
        alpha_pct=ret_pct - bh_pct,
        max_drawdown_pct=max_dd,
        sharpe=sharpe,
        sortino=sortino,
        calmar=calmar,
        profit_factor=pf,
        closed_trades=len(trades),
        wins=len(wins_list),
        losses=len(loss_list),
        win_rate_pct=(len(wins_list) / len(trades)) * 100.0 if trades else None,
        avg_win_pct=(sum(t.return_pct for t in wins_list) / len(wins_list)) if wins_list else None,
        avg_loss_pct=(sum(t.return_pct for t in loss_list) / len(loss_list)) if loss_list else None,
        avg_hold_bars=(sum(t.hold_bars for t in trades) / len(trades)) if trades else None,
        total_fees_usd=total_fees,
    )

    req_folds = walk_forward_folds if walk_forward_folds is not None else (4 if len(bars) >= 40 else 0)
    folds: list[WalkForwardFold] = []
    if req_folds >= 2 and len(bars) >= req_folds * 4:
        fsize = len(bars) // req_folds
        for f in range(req_folds):
            s_idx = f * fsize
            e_idx = len(bars) - 1 if f == req_folds - 1 else (f + 1) * fsize - 1
            sub_eq = equity_curve[s_idx : e_idx + 1]
            sub_bh = benchmark_curve[s_idx : e_idx + 1]
            f_trades = [t for t in trades if bars[s_idx].ts <= t.exit_ts <= bars[e_idx].ts]
            f_wins = sum(1 for t in f_trades if t.pnl_usd > 0)
            fpk = sub_eq[0][1]
            fdd = 0.0
            for _, v in sub_eq:
                if v > fpk:
                    fpk = v
                if fpk > 0:
                    fdd = max(fdd, ((fpk - v) / fpk) * 100.0)
            f_sh, _ = _sharpe_sortino(sub_eq, bars_per_year)
            folds.append(
                WalkForwardFold(
                    fold=f + 1,
                    from_iso=bars[s_idx].iso,
                    through_iso=bars[e_idx].iso,
                    bars=e_idx - s_idx + 1,
                    return_pct=((sub_eq[-1][1] - sub_eq[0][1]) / sub_eq[0][1]) * 100.0 if sub_eq[0][1] > 0 else 0.0,
                    buy_hold_pct=((sub_bh[-1][1] - sub_bh[0][1]) / sub_bh[0][1]) * 100.0 if sub_bh[0][1] > 0 else 0.0,
                    max_drawdown_pct=fdd,
                    sharpe=f_sh,
                    trades=len(f_trades),
                    win_rate_pct=(f_wins / len(f_trades)) * 100.0 if f_trades else None,
                )
            )

    clean_pair = pair.strip() or "CUSTOM"
    clean_name = (name.strip() if name else f"{clean_pair} Custom Strategy")[:60]
    cost_bps = fee_bps + slippage_bps
    clean_desc = (
        description.strip()
        if description
        else f"Trades {clean_pair} on {len(bars):,} {iv} bars using {strat_title} with {int(round(default_size_pct))}% sizing and {cost_bps:g} bps cost."
    )
    for ch in (":", "·", "—", "–"):
        clean_desc = clean_desc.replace(ch, " ")
    clean_desc = " ".join(clean_desc.split())

    sides = {t.side for t in trades}
    order_action = f"Long & short {clean_pair}" if ("long" in sides and "short" in sides) else (f"Short {clean_pair}" if "short" in sides else f"Buy {clean_pair}")
    order_sub_parts = [f"{int(round(default_size_pct))}%"]
    if hold_bars:
        order_sub_parts.append(f"{hold_bars} bars")
    if fee_bps > 0:
        order_sub_parts.append(f"{fee_bps:g} bps")

    flow_map: dict[str, str] = {
        "data_title": (flow or {}).get("data_title", clean_pair),
        "data_subtitle": (flow or {}).get("data_subtitle", f"{len(bars)} {iv} bars"),
        "strategy_title": (flow or {}).get("strategy_title", strat_title),
        "strategy_subtitle": (flow or {}).get("strategy_subtitle", strat_sub),
        "order_title": (flow or {}).get("order_title", order_action),
        "order_subtitle": (flow or {}).get("order_subtitle", ", ".join(order_sub_parts)),
    }
    if flow and flow.get("model_title"):
        flow_map["model_title"] = flow["model_title"]
        flow_map["model_subtitle"] = flow.get("model_subtitle", "Custom model")

    return DataframeBacktestResult(
        pair=clean_pair,
        name=clean_name,
        description=clean_desc,
        interval=iv,
        from_iso=bars[0].iso,
        through_iso=bars[-1].iso,
        bars_count=len(bars),
        fee_bps=fee_bps,
        slippage_bps=slippage_bps,
        fill_on=fill_on,
        stats=stats,
        equity_curve=equity_curve,
        benchmark_curve=benchmark_curve,
        drawdown_curve=dd_curve,
        bars=bars,
        trades=trades,
        walk_forward_folds=folds,
        flow=flow_map,
    )
