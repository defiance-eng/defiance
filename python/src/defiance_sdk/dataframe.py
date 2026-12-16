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
from typing import Any, Callable, Iterator, Literal, Mapping, Sequence, overload

from .dataframe_visuals import render_backtest_card_svg, render_backtest_report_html

TradeSide = Literal["long", "short"]
FeeTier = Literal["maker", "taker"]
OrderType = Literal["market", "limit"]
FundingRateUnit = Literal["decimal", "pct", "bps"]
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


@dataclass(frozen=True)
class TakeProfitTarget:
    close_pct: float
    profit_pct: float | None = None
    atr_multiple: float | None = None
    price: float | None = None
    of_initial: bool = False
    move_stop_to_breakeven: bool = False
    activate_trailing_stop: bool = False
    fee_tier: FeeTier | None = None
    reason: str | None = None


class _CausalHistoryView(Sequence[DataframeBar]):
    """Zero-copy read-only prefix view over bars[0..length-1] for O(N) causal callbacks."""

    __slots__ = ("_bars", "_length")

    def __init__(self, bars: Sequence[DataframeBar], length: int) -> None:
        self._bars = bars
        self._length = length

    def __len__(self) -> int:
        return self._length

    @overload
    def __getitem__(self, index: int) -> DataframeBar: ...

    @overload
    def __getitem__(self, index: slice) -> tuple[DataframeBar, ...]: ...

    def __getitem__(self, index: int | slice) -> DataframeBar | tuple[DataframeBar, ...]:
        if isinstance(index, slice):
            start, stop, step = index.indices(self._length)
            return tuple(self._bars[i] for i in range(start, stop, step))
        if index < 0:
            index += self._length
        if index < 0 or index >= self._length:
            raise IndexError("history index out of range")
        return self._bars[index]

    def __iter__(self) -> Iterator[DataframeBar]:
        for i in range(self._length):
            yield self._bars[i]


@dataclass
class OpenPositionState:
    position_id: int
    side: TradeSide
    entry_ts: int
    entry_iso: str
    entry_index: int
    entry_price: float
    size_usd: float
    initial_size_usd: float
    notional_usd: float
    initial_notional_usd: float
    remaining_pct: float
    leverage: float
    entry_fee_tier: FeeTier = "taker"
    high_water_price: float = 0.0
    low_water_price: float = 0.0
    current_stop_price: float | None = None
    current_take_profit_price: float | None = None
    liquidation_price: float | None = None
    breakeven_active: bool = False
    trailing_active: bool = False
    accrued_funding_usd: float = 0.0
    partial_exits_count: int = 0
    take_profit_pct: float | None = None
    stop_loss_pct: float | None = None
    stop_loss_price: float | None = None
    take_profit_price: float | None = None
    trailing_stop_pct: float | None = None
    trailing_stop_atr: float | None = None
    trailing_activation_pct: float | None = None
    breakeven_trigger_pct: float | None = None
    breakeven_offset_pct: float | None = None
    hold_bars: int | None = None
    reason: str | None = None


@dataclass(frozen=True)
class StrategyContext:
    index: int
    history: Sequence[DataframeBar]
    prev_bar: DataframeBar | None
    position: OpenPositionState | None
    equity: float
    cash: float
    bars_in_position: int
    unrealized_pct: float
    price_move_pct: float = 0.0
    atr: float | None = None


@dataclass(frozen=True)
class DataframeTrade:
    id: int
    position_id: int
    side: TradeSide
    is_partial: bool
    closed_pct: float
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
    funding_usd: float
    entry_fee_tier: FeeTier
    exit_fee_tier: FeeTier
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

    @property
    def win_rate(self) -> float | None:
        return self.win_rate_pct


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
    completed_positions: int
    partial_exits: int
    liquidations: int
    wins: int
    losses: int
    win_rate_pct: float | None
    avg_win_pct: float | None
    avg_loss_pct: float | None
    avg_hold_bars: float | None
    avg_leverage: float | None
    max_leverage: float | None
    total_fees_usd: float
    total_funding_usd: float

    @property
    def win_rate(self) -> float | None:
        return self.win_rate_pct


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
    maker_fee_bps: float
    taker_fee_bps: float
    slippage_bps: float
    leverage: float
    funding_rate_bps: float
    funding_interval_hours: float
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
    if hasattr(data, "to_dicts") and callable(data.to_dicts):
        return list(data.to_dicts())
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
        raw_open = _to_float(lower.get("open", lower.get("o")))
        open_px = raw_open if raw_open is not None and raw_open > 0 else close
        raw_high = _to_float(lower.get("high", lower.get("h")))
        raw_low = _to_float(lower.get("low", lower.get("l")))
        high = max(raw_high if raw_high is not None else close, open_px, close)
        low = min(raw_low if raw_low is not None and raw_low > 0 else close, open_px, close)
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


def _compute_causal_atr(bars: Sequence[DataframeBar], period: int, atr_column: str | None) -> list[float | None]:
    out: list[float | None] = [None] * len(bars)
    if atr_column:
        for i, b in enumerate(bars):
            v = _read_col(b, atr_column)
            out[i] = v if v is not None and v > 0 else None
        return out
    p = max(1, int(period))
    tr_sum = 0.0
    prev_atr: float | None = None
    for i, b in enumerate(bars):
        prev_close = bars[i - 1].close if i > 0 else b.open
        tr = max(b.high - b.low, abs(b.high - prev_close), abs(b.low - prev_close))
        if i < p - 1:
            tr_sum += tr
        elif i == p - 1:
            tr_sum += tr
            prev_atr = tr_sum / p
            out[i] = prev_atr
        else:
            prev_atr = ((prev_atr if prev_atr is not None else tr) * (p - 1) + tr) / p
            out[i] = prev_atr
    return out


def _coerce_target(item: TakeProfitTarget | Mapping[str, Any]) -> TakeProfitTarget:
    if isinstance(item, TakeProfitTarget):
        return item
    return TakeProfitTarget(
        close_pct=float(item.get("close_pct", item.get("closePct", 100.0))),
        profit_pct=_to_float(item.get("profit_pct", item.get("profitPct"))),
        atr_multiple=_to_float(item.get("atr_multiple", item.get("atrMultiple"))),
        price=_to_float(item.get("price")),
        of_initial=bool(item.get("of_initial", item.get("ofInitial", False))),
        move_stop_to_breakeven=bool(item.get("move_stop_to_breakeven", item.get("moveStopToBreakeven", False))),
        activate_trailing_stop=bool(item.get("activate_trailing_stop", item.get("activateTrailingStop", False))),
        fee_tier=item.get("fee_tier", item.get("feeTier")),
        reason=item.get("reason"),
    )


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
        if side in ("reduce", "partial", "scale_out"):
            return {**action, "side": "reduce"}
        if side in ("update", "modify"):
            return {**action, "side": "update"}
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


def _pick_opt(d: Mapping[str, Any], snake: str, camel: str, default: Any = None) -> Any:
    if snake in d and d[snake] is not None:
        return d[snake]
    if camel in d and d[camel] is not None:
        return d[camel]
    return default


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
    size_usd: float | None = None,
    leverage: float = 1.0,
    leverage_column: str | None = None,
    fee_bps: float = 5.0,
    maker_fee_bps: float | None = None,
    taker_fee_bps: float | None = None,
    entry_fee_tier: FeeTier = "taker",
    exit_fee_tier: FeeTier = "taker",
    tp_fee_tier: FeeTier | None = None,
    slippage_bps: float = 0.0,
    funding_rate_bps: float = 0.0,
    funding_rate_column: str | None = None,
    funding_rate_unit: FundingRateUnit = "decimal",
    funding_interval_hours: float = 8.0,
    take_profit_pct: float | None = None,
    stop_loss_pct: float | None = None,
    take_profit_atr: float | None = None,
    stop_loss_atr: float | None = None,
    trailing_stop_pct: float | None = None,
    trailing_stop_atr: float | None = None,
    trailing_activation_pct: float | None = None,
    breakeven_trigger_pct: float | None = None,
    breakeven_offset_pct: float | None = None,
    take_profit_targets: Sequence[TakeProfitTarget | Mapping[str, Any]] | None = None,
    atr_period: int = 14,
    atr_column: str | None = None,
    enable_liquidation: bool = True,
    maintenance_margin_pct: float = 0.5,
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
    default_size_pct = min(100.0, max(0.01, float(size_pct)))
    default_leverage = max(0.1, float(leverage))
    base_fee_bps = max(0.0, float(fee_bps))
    eff_maker_bps = max(0.0, float(maker_fee_bps)) if maker_fee_bps is not None else base_fee_bps
    eff_taker_bps = max(0.0, float(taker_fee_bps)) if taker_fee_bps is not None else base_fee_bps
    eff_tp_tier: FeeTier = tp_fee_tier if tp_fee_tier is not None else ("maker" if maker_fee_bps is not None else exit_fee_tier)
    slippage_bps = max(0.0, float(slippage_bps))
    const_funding_bps = float(funding_rate_bps) if math.isfinite(funding_rate_bps) else 0.0
    funding_interval_hours = max(0.25, float(funding_interval_hours))
    funding_interval_ms = int(round(funding_interval_hours * 3_600_000.0))
    mm_rate = max(0.0, float(maintenance_margin_pct) / 100.0)
    atr_series = _compute_causal_atr(bars, atr_period, atr_column)
    default_targets = [_coerce_target(t) for t in (take_profit_targets or ())]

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
            prev = ctx.prev_bar
            ex_col = _pick_opt(rule, "exit_column", "exitColumn")
            ex_op = _pick_opt(rule, "exit_operator", "exitOperator")
            ex_thr = _pick_opt(rule, "exit_threshold", "exitThreshold")
            if ctx.position and ex_col and ex_op is not None and ex_thr is not None:
                if _eval_op(_read_col(prev, str(ex_col)) if prev else None, _read_col(bar, str(ex_col)), str(ex_op), float(ex_thr)):
                    return {"side": "close", "reason": f"{ex_col} {ex_op} {ex_thr}"}
            if _eval_op(_read_col(prev, col) if prev else None, _read_col(bar, col), op, thr):
                return {
                    **rule,
                    "side": entry_side,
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
    remaining_entry_fee = 0.0
    pos_targets: list[TakeProfitTarget] = []
    hit_targets: set[int] = set()
    pending: dict[str, Any] | None = None
    total_fees = 0.0
    total_funding = 0.0
    next_id = 1
    next_pos_id = 1
    trades: list[DataframeTrade] = []
    equity_curve: list[tuple[str, float]] = []
    benchmark_curve: list[tuple[str, float]] = []
    first_close = bars[0].close

    def fee_rate(tier: FeeTier) -> float:
        return (eff_maker_bps if tier == "maker" else eff_taker_bps) / 10_000.0

    def resolve_tier(order: Mapping[str, Any] | None, fallback: FeeTier) -> FeeTier:
        if order:
            ft = _pick_opt(order, "fee_tier", "feeTier")
            if ft in ("maker", "taker"):
                return ft
            ot = _pick_opt(order, "order_type", "orderType")
            if ot == "limit":
                return "maker"
            if ot == "market":
                return "taker"
        return fallback

    def exec_px(raw_px: float, side: TradeSide, is_entry: bool, tier: FeeTier) -> float:
        if tier == "maker" or slippage_bps <= 0.0:
            return raw_px
        d = 1.0 if (side == "long" and is_entry) or (side == "short" and not is_entry) else -1.0
        return raw_px * (1.0 + d * (slippage_bps / 10_000.0))

    def read_funding_decimal(bar: DataframeBar) -> float:
        if funding_rate_column:
            raw = _read_col(bar, funding_rate_column)
            if raw is not None:
                if funding_rate_unit == "bps":
                    return raw / 10_000.0
                if funding_rate_unit == "pct":
                    return raw / 100.0
                return raw
        return const_funding_bps / 10_000.0

    def calc_liq_price(pos: OpenPositionState) -> float | None:
        if not enable_liquidation or pos.leverage <= 1.0 or pos.notional_usd <= 0.0:
            return None
        d = 1.0 if pos.side == "long" else -1.0
        eff_margin = pos.size_usd - pos.accrued_funding_usd
        liq_move = (eff_margin / pos.notional_usd) - mm_rate
        if liq_move <= 0.0:
            return pos.entry_price
        px = pos.entry_price * (1.0 - d * liq_move)
        return px if px > 0.0 else None

    def calc_effective_stop(pos: OpenPositionState, bar_atr: float | None) -> tuple[float, str] | None:
        d = 1.0 if pos.side == "long" else -1.0
        cands: list[tuple[float, str]] = []
        if pos.stop_loss_price is not None and pos.stop_loss_price > 0:
            cands.append((pos.stop_loss_price, "stop_loss"))
        if pos.stop_loss_pct is not None and pos.stop_loss_pct > 0:
            p = pos.entry_price * (1.0 - d * (pos.stop_loss_pct / 100.0))
            if p > 0:
                cands.append((p, "stop_loss"))
        if pos.breakeven_active:
            off = pos.breakeven_offset_pct or 0.0
            p = pos.entry_price * (1.0 + d * (off / 100.0))
            if p > 0:
                cands.append((p, "breakeven_stop"))
        if pos.trailing_active and pos.trailing_stop_pct is not None and pos.trailing_stop_pct > 0:
            p = pos.high_water_price * (1.0 - pos.trailing_stop_pct / 100.0) if pos.side == "long" else pos.low_water_price * (1.0 + pos.trailing_stop_pct / 100.0)
            if p > 0:
                cands.append((p, "trailing_stop"))
        if pos.trailing_active and pos.trailing_stop_atr is not None and pos.trailing_stop_atr > 0 and bar_atr and bar_atr > 0:
            p = pos.high_water_price - pos.trailing_stop_atr * bar_atr if pos.side == "long" else pos.low_water_price + pos.trailing_stop_atr * bar_atr
            if p > 0:
                cands.append((p, "trailing_stop"))
        if not cands:
            return None
        return max(cands, key=lambda c: c[0]) if pos.side == "long" else min(cands, key=lambda c: c[0])

    def calc_effective_tp(pos: OpenPositionState) -> float | None:
        d = 1.0 if pos.side == "long" else -1.0
        cands: list[float] = []
        if pos.take_profit_price is not None and pos.take_profit_price > 0:
            cands.append(pos.take_profit_price)
        if pos.take_profit_pct is not None and pos.take_profit_pct > 0:
            p = pos.entry_price * (1.0 + d * (pos.take_profit_pct / 100.0))
            if p > 0:
                cands.append(p)
        if not cands:
            return None
        return min(cands) if pos.side == "long" else max(cands)

    def sync_pos(pos: OpenPositionState, bar_atr: float | None) -> None:
        st = calc_effective_stop(pos, bar_atr)
        pos.current_stop_price = st[0] if st else None
        pos.current_take_profit_price = calc_effective_tp(pos)
        pos.liquidation_price = calc_liq_price(pos)
        pos.remaining_pct = max(0.0, min(100.0, (pos.size_usd / pos.initial_size_usd) * 100.0)) if pos.initial_size_usd > 0 else 0.0

    def reduce_pos(
        bar: DataframeBar,
        idx: int,
        raw_exit: float,
        frac_of_remaining: float,
        reason: str,
        tier: FeeTier,
        override_trigger: str | None = None,
    ) -> None:
        nonlocal cash, position, remaining_entry_fee, pos_targets, hit_targets, total_fees, total_funding, next_id
        if position is None:
            return
        frac = min(1.0, max(0.0, frac_of_remaining))
        if frac <= 1e-9:
            return
        is_full = frac >= 0.999999
        actual_frac = 1.0 if is_full else frac
        epx = raw_exit if reason == "liquidation" else exec_px(raw_exit, position.side, False, tier)
        d = 1.0 if position.side == "long" else -1.0

        closed_size = position.size_usd * actual_frac
        closed_notional = position.notional_usd * actual_frac
        closed_entry_fee = remaining_entry_fee * actual_frac
        closed_funding = position.accrued_funding_usd * actual_frac
        closed_pct = (closed_size / position.initial_size_usd) * 100.0 if position.initial_size_usd > 0 else 100.0

        if reason == "liquidation":
            exit_fee = closed_notional * fee_rate("taker")
            net_pnl = -(closed_size + closed_entry_fee)
        else:
            gross_ret = ((epx - position.entry_price) / position.entry_price) * d
            gross_pnl = closed_notional * gross_ret
            exit_notional = max(0.0, closed_notional + gross_pnl)
            exit_fee = exit_notional * fee_rate(tier)
            released = max(0.0, closed_size + gross_pnl - closed_funding - exit_fee)
            cash += released
            net_pnl = released - closed_size - closed_entry_fee

        total_fees += exit_fee
        total_funding += closed_funding
        tot_fee = closed_entry_fee + exit_fee
        ret_pct = (net_pnl / closed_size) * 100.0 if closed_size > 0 else 0.0

        trades.append(
            DataframeTrade(
                id=next_id,
                position_id=position.position_id,
                side=position.side,
                is_partial=not is_full,
                closed_pct=round(closed_pct, 2),
                entry_ts=position.entry_ts,
                entry_iso=position.entry_iso,
                exit_ts=bar.ts,
                exit_iso=bar.iso,
                entry_price=position.entry_price,
                exit_price=epx,
                size_usd=closed_size,
                notional_usd=closed_notional,
                leverage=position.leverage,
                pnl_usd=net_pnl,
                return_pct=ret_pct,
                fees_usd=tot_fee,
                funding_usd=closed_funding,
                entry_fee_tier=position.entry_fee_tier,
                exit_fee_tier=tier,
                hold_bars=max(1, idx - position.entry_index),
                exit_reason=reason,
                trigger_reason=override_trigger or position.reason or strat_title,
            )
        )
        next_id += 1
        if is_full:
            position = None
            remaining_entry_fee = 0.0
            pos_targets = []
            hit_targets = set()
        else:
            position.size_usd = max(0.0, position.size_usd - closed_size)
            position.notional_usd = max(0.0, position.notional_usd - closed_notional)
            remaining_entry_fee = max(0.0, remaining_entry_fee - closed_entry_fee)
            position.accrued_funding_usd -= closed_funding
            position.partial_exits_count += 1
            sync_pos(position, atr_series[idx])

    def update_pos(pos: OpenPositionState, order: Mapping[str, Any], bar_atr: float | None) -> None:
        d = 1.0 if pos.side == "long" else -1.0
        sl_px = _to_float(_pick_opt(order, "stop_loss_price", "stopLossPrice"))
        tp_px = _to_float(_pick_opt(order, "take_profit_price", "takeProfitPrice"))
        sl_pct = _to_float(_pick_opt(order, "stop_loss_pct", "stopLossPct"))
        tp_pct = _to_float(_pick_opt(order, "take_profit_pct", "takeProfitPct"))
        sl_atr = _to_float(_pick_opt(order, "stop_loss_atr", "stopLossAtr"))
        tp_atr = _to_float(_pick_opt(order, "take_profit_atr", "takeProfitAtr"))
        tr_pct = _to_float(_pick_opt(order, "trailing_stop_pct", "trailingStopPct"))
        tr_atr = _to_float(_pick_opt(order, "trailing_stop_atr", "trailingStopAtr"))
        tr_act = _to_float(_pick_opt(order, "trailing_activation_pct", "trailingActivationPct"))
        be_trig = _to_float(_pick_opt(order, "breakeven_trigger_pct", "breakevenTriggerPct"))
        be_off = _to_float(_pick_opt(order, "breakeven_offset_pct", "breakevenOffsetPct"))
        hb = _pick_opt(order, "hold_bars", "holdBars")
        if sl_px is not None:
            pos.stop_loss_price = sl_px
        if tp_px is not None:
            pos.take_profit_price = tp_px
        if sl_pct is not None:
            pos.stop_loss_pct = sl_pct
        if tp_pct is not None:
            pos.take_profit_pct = tp_pct
        if sl_atr is not None and bar_atr and bar_atr > 0:
            pos.stop_loss_price = max(1e-9, pos.entry_price - d * sl_atr * bar_atr)
        if tp_atr is not None and bar_atr and bar_atr > 0:
            pos.take_profit_price = max(1e-9, pos.entry_price + d * tp_atr * bar_atr)
        if tr_pct is not None:
            pos.trailing_stop_pct = tr_pct
            if pos.trailing_activation_pct is None:
                pos.trailing_active = True
        if tr_atr is not None:
            pos.trailing_stop_atr = tr_atr
            if pos.trailing_activation_pct is None:
                pos.trailing_active = True
        if tr_act is not None:
            pos.trailing_activation_pct = tr_act
        if be_trig is not None:
            pos.breakeven_trigger_pct = be_trig
        if be_off is not None:
            pos.breakeven_offset_pct = be_off
        if _pick_opt(order, "move_stop_to_breakeven", "moveStopToBreakeven"):
            pos.breakeven_active = True
        if hb is not None:
            pos.hold_bars = int(hb)
        sync_pos(pos, bar_atr)

    def open_pos(bar: DataframeBar, idx: int, raw_entry: float, order: Mapping[str, Any]) -> None:
        nonlocal cash, position, remaining_entry_fee, pos_targets, hit_targets, total_fees, next_pos_id
        side = order["side"]
        if side not in ("long", "short") or cash <= 0:
            return
        col_lev = _read_col(bar, leverage_column) if leverage_column else None
        ord_lev = _to_float(order.get("leverage"))
        lev = max(0.1, ord_lev if ord_lev is not None and ord_lev > 0 else (col_lev if col_lev is not None and col_lev > 0 else default_leverage))
        tier = resolve_tier(order, entry_fee_tier)
        ef_rate = fee_rate(tier)
        epx = exec_px(raw_entry, side, True, tier)

        req_usd = _to_float(_pick_opt(order, "size_usd", "sizeUsd", size_usd))
        if req_usd is not None and req_usd > 0:
            alloc = min(cash, req_usd)
        else:
            spct = min(100.0, max(0.01, _to_float(_pick_opt(order, "size_pct", "sizePct")) or default_size_pct))
            alloc = cash * (spct / 100.0)
        if alloc <= 0:
            return

        sz = alloc / (1.0 + lev * ef_rate)
        notional = sz * lev
        efee = alloc - sz
        if sz <= 0:
            return
        cash = max(0.0, cash - alloc)
        total_fees += efee
        remaining_entry_fee = efee

        d = 1.0 if side == "long" else -1.0
        bar_atr = atr_series[idx]
        sl_atr = _to_float(_pick_opt(order, "stop_loss_atr", "stopLossAtr", stop_loss_atr))
        tp_atr = _to_float(_pick_opt(order, "take_profit_atr", "takeProfitAtr", take_profit_atr))
        init_sl_px = _to_float(_pick_opt(order, "stop_loss_price", "stopLossPrice"))
        if init_sl_px is None and sl_atr and sl_atr > 0 and bar_atr and bar_atr > 0:
            init_sl_px = max(1e-9, epx - d * sl_atr * bar_atr)
        init_tp_px = _to_float(_pick_opt(order, "take_profit_price", "takeProfitPrice"))
        if init_tp_px is None and tp_atr and tp_atr > 0 and bar_atr and bar_atr > 0:
            init_tp_px = max(1e-9, epx + d * tp_atr * bar_atr)

        tr_pct = _to_float(_pick_opt(order, "trailing_stop_pct", "trailingStopPct", trailing_stop_pct))
        tr_atr = _to_float(_pick_opt(order, "trailing_stop_atr", "trailingStopAtr", trailing_stop_atr))
        tr_act = _to_float(_pick_opt(order, "trailing_activation_pct", "trailingActivationPct", trailing_activation_pct))
        has_trail = bool((tr_pct and tr_pct > 0) or (tr_atr and tr_atr > 0))
        raw_t = _pick_opt(order, "take_profit_targets", "takeProfitTargets")
        pos_targets = [_coerce_target(t) for t in raw_t] if raw_t else list(default_targets)
        hit_targets = set()

        position = OpenPositionState(
            position_id=next_pos_id,
            side=side,
            entry_ts=bar.ts,
            entry_iso=bar.iso,
            entry_index=idx,
            entry_price=epx,
            size_usd=sz,
            initial_size_usd=sz,
            notional_usd=notional,
            initial_notional_usd=notional,
            remaining_pct=100.0,
            leverage=lev,
            entry_fee_tier=tier,
            high_water_price=epx,
            low_water_price=epx,
            breakeven_active=False,
            trailing_active=has_trail and not (tr_act and tr_act > 0),
            take_profit_pct=_to_float(_pick_opt(order, "take_profit_pct", "takeProfitPct", take_profit_pct)),
            stop_loss_pct=_to_float(_pick_opt(order, "stop_loss_pct", "stopLossPct", stop_loss_pct)),
            stop_loss_price=init_sl_px,
            take_profit_price=init_tp_px,
            trailing_stop_pct=tr_pct,
            trailing_stop_atr=tr_atr,
            trailing_activation_pct=tr_act,
            breakeven_trigger_pct=_to_float(_pick_opt(order, "breakeven_trigger_pct", "breakevenTriggerPct", breakeven_trigger_pct)),
            breakeven_offset_pct=_to_float(_pick_opt(order, "breakeven_offset_pct", "breakevenOffsetPct", breakeven_offset_pct)),
            hold_bars=_pick_opt(order, "hold_bars", "holdBars", hold_bars),
            reason=order.get("reason"),
        )
        next_pos_id += 1
        sync_pos(position, bar_atr)

    def mark_eq(px: float) -> float:
        if position is None:
            return cash
        d = 1.0 if position.side == "long" else -1.0
        unr = position.notional_usd * (((px - position.entry_price) / position.entry_price) * d)
        return max(0.0, cash + max(0.0, position.size_usd + unr - position.accrued_funding_usd))

    def exec_order(bar: DataframeBar, idx: int, px: float, order: Mapping[str, Any]) -> None:
        bar_atr = atr_series[idx]
        if order["side"] == "update":
            if position is not None:
                update_pos(position, order, bar_atr)
            return
        if order["side"] == "reduce":
            if position is None:
                return
            tier = resolve_tier(order, exit_fee_tier)
            pct_init = _to_float(_pick_opt(order, "pct_of_initial", "pctOfInitial"))
            pct_rem = _to_float(order.get("pct"))
            if pct_init is not None and pct_init > 0:
                target_sz = position.initial_size_usd * (min(100.0, pct_init) / 100.0)
                frac = min(1.0, target_sz / position.size_usd) if position.size_usd > 0 else 1.0
            elif pct_rem is not None and pct_rem > 0:
                frac = min(1.0, pct_rem / 100.0)
            else:
                frac = 1.0
            reduce_pos(bar, idx, px, frac, "signal" if frac >= 0.999999 else "partial_exit", tier, order.get("reason"))
            if position is not None:
                update_pos(position, order, bar_atr)
            return
        if order["side"] == "close":
            if position is not None:
                reduce_pos(bar, idx, px, 1.0, "signal", resolve_tier(order, exit_fee_tier))
            return
        if position is not None:
            if position.side == order["side"] or not allow_flip:
                return
            reduce_pos(bar, idx, px, 1.0, "flip", resolve_tier(order, exit_fee_tier))
        open_pos(bar, idx, px, order)

    for i, bar in enumerate(bars):
        bar_atr = atr_series[i]
        if pending is not None and fill_on == "next_open":
            exec_order(bar, i, bar.open, pending)
            pending = None

        if position is not None and i > position.entry_index:
            crossings = (bar.ts // funding_interval_ms) - (bars[i - 1].ts // funding_interval_ms)
            if crossings > 0:
                rate = read_funding_decimal(bar)
                if rate != 0.0:
                    d = 1.0 if position.side == "long" else -1.0
                    position.accrued_funding_usd += position.notional_usd * rate * d * crossings
                    sync_pos(position, bar_atr)

        if position is not None:
            d = 1.0 if position.side == "long" else -1.0
            liq_px = calc_liq_price(position)
            is_liq = liq_px is not None and ((position.side == "long" and bar.low <= liq_px) or (position.side == "short" and bar.high >= liq_px))
            if is_liq and liq_px is not None:
                exec_liq = min(bar.open, liq_px) if position.side == "long" else max(bar.open, liq_px)
                reduce_pos(bar, i, exec_liq, 1.0, "liquidation", "taker")
            else:
                eff_stop = calc_effective_stop(position, bar_atr)
                stop_hit = eff_stop is not None and ((position.side == "long" and bar.low <= eff_stop[0]) or (position.side == "short" and bar.high >= eff_stop[0]))
                if stop_hit and eff_stop is not None:
                    exec_sl = min(bar.open, eff_stop[0]) if position.side == "long" else max(bar.open, eff_stop[0])
                    reduce_pos(bar, i, exec_sl, 1.0, eff_stop[1], exit_fee_tier)
                else:
                    if position is not None and pos_targets:
                        for t_idx, target in enumerate(pos_targets):
                            if position is None:
                                break
                            if t_idx in hit_targets:
                                continue
                            t_px: float | None = None
                            if target.price is not None and target.price > 0:
                                t_px = target.price
                            elif target.atr_multiple is not None and target.atr_multiple > 0 and bar_atr and bar_atr > 0:
                                t_px = position.entry_price + d * target.atr_multiple * bar_atr
                            elif target.profit_pct is not None and target.profit_pct > 0:
                                t_px = position.entry_price * (1.0 + d * (target.profit_pct / 100.0))
                            if t_px is None or t_px <= 0:
                                continue
                            hit_t = bar.high >= t_px if position.side == "long" else bar.low <= t_px
                            if not hit_t:
                                continue
                            hit_targets.add(t_idx)
                            exec_tp = max(bar.open, t_px) if position.side == "long" else min(bar.open, t_px)
                            frac = min(1.0, max(0.0, target.close_pct / 100.0))
                            if target.of_initial and position.size_usd > 0:
                                frac = min(1.0, (position.initial_size_usd * (target.close_pct / 100.0)) / position.size_usd)
                            reduce_pos(
                                bar,
                                i,
                                exec_tp,
                                frac,
                                "take_profit" if frac >= 0.999999 else "partial_exit",
                                target.fee_tier or eff_tp_tier,
                                target.reason or f"TP{t_idx + 1} hit",
                            )
                            if position is not None:
                                if target.move_stop_to_breakeven:
                                    position.breakeven_active = True
                                if target.activate_trailing_stop:
                                    position.trailing_active = True
                                sync_pos(position, bar_atr)

                    if position is not None:
                        tp_px = calc_effective_tp(position)
                        tp_hit = tp_px is not None and ((position.side == "long" and bar.high >= tp_px) or (position.side == "short" and bar.low <= tp_px))
                        if tp_hit and tp_px is not None:
                            exec_tp = max(bar.open, tp_px) if position.side == "long" else min(bar.open, tp_px)
                            reduce_pos(bar, i, exec_tp, 1.0, "take_profit", eff_tp_tier)
                        elif position.hold_bars and position.hold_bars > 0 and i - position.entry_index >= position.hold_bars:
                            reduce_pos(bar, i, bar.close, 1.0, "hold_limit", exit_fee_tier)

                    if position is not None:
                        position.high_water_price = max(position.high_water_price, bar.high)
                        position.low_water_price = min(position.low_water_price, bar.low)
                        best_px = position.high_water_price if position.side == "long" else position.low_water_price
                        fav_pct = ((best_px - position.entry_price) / position.entry_price) * d * 100.0
                        if not position.breakeven_active and position.breakeven_trigger_pct and position.breakeven_trigger_pct > 0 and fav_pct >= position.breakeven_trigger_pct:
                            position.breakeven_active = True
                        if not position.trailing_active and position.trailing_activation_pct and position.trailing_activation_pct > 0 and fav_pct >= position.trailing_activation_pct:
                            position.trailing_active = True
                        sync_pos(position, bar_atr)

        price_move_pct = (
            ((bar.close - position.entry_price) / position.entry_price) * (1.0 if position.side == "long" else -1.0) * 100.0
            if position is not None
            else 0.0
        )
        unr_pct = price_move_pct * position.leverage if position is not None else 0.0
        ctx = StrategyContext(
            index=i,
            history=_CausalHistoryView(bars, i + 1),
            prev_bar=bars[i - 1] if i > 0 else None,
            position=position,
            equity=mark_eq(bar.close),
            cash=cash,
            bars_in_position=(i - position.entry_index) if position is not None else 0,
            unrealized_pct=unr_pct,
            price_move_pct=price_move_pct,
            atr=bar_atr,
        )
        sig = _normalize_signal(strat_fn(bar, ctx))
        if sig is not None:
            if sig["side"] == "update":
                if position is not None:
                    update_pos(position, sig, bar_atr)
            elif fill_on == "close":
                exec_order(bar, i, bar.close, sig)
            elif i < len(bars) - 1:
                pending = sig

        equity_curve.append((bar.iso, mark_eq(bar.close)))
        benchmark_curve.append((bar.iso, initial_cash * (bar.close / first_close)))

    if position is not None:
        reduce_pos(bars[-1], len(bars) - 1, bars[-1].close, 1.0, "end_of_data", exit_fee_tier)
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
    ratio = end_eq / initial_cash if initial_cash > 0 else 0.0
    ann_ret = ((ratio ** (1.0 / span_years)) - 1.0) * 100.0 if ratio > 0 and span_years >= 0.25 else ret_pct / span_years
    calmar = ann_ret / max_dd if max_dd > 0.01 else None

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
        completed_positions=len({t.position_id for t in trades}),
        partial_exits=sum(1 for t in trades if t.is_partial),
        liquidations=sum(1 for t in trades if t.exit_reason == "liquidation"),
        wins=len(wins_list),
        losses=len(loss_list),
        win_rate_pct=(len(wins_list) / len(trades)) * 100.0 if trades else None,
        avg_win_pct=(sum(t.return_pct for t in wins_list) / len(wins_list)) if wins_list else None,
        avg_loss_pct=(sum(t.return_pct for t in loss_list) / len(loss_list)) if loss_list else None,
        avg_hold_bars=(sum(t.hold_bars for t in trades) / len(trades)) if trades else None,
        avg_leverage=(sum(t.leverage for t in trades) / len(trades)) if trades else None,
        max_leverage=max((t.leverage for t in trades), default=None),
        total_fees_usd=total_fees,
        total_funding_usd=total_funding,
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
    fee_note = f"{eff_maker_bps:g}/{eff_taker_bps:g} bps maker/taker" if eff_maker_bps != eff_taker_bps else f"{eff_taker_bps + slippage_bps:g} bps cost"
    eff_lev = stats.avg_leverage if stats.avg_leverage is not None else default_leverage
    lev_note = f" at {eff_lev:.1f}x".replace(".0x", "x") if eff_lev > 1.05 else ""
    clean_desc = (
        description.strip()
        if description
        else f"Trades {clean_pair} on {len(bars):,} {iv} bars using {strat_title} with {int(round(default_size_pct))}% sizing{lev_note} and {fee_note}."
    )
    for ch in (":", "·", "—", "–"):
        clean_desc = clean_desc.replace(ch, " ")
    clean_desc = " ".join(clean_desc.split())

    sides = {t.side for t in trades}
    order_action = f"Long & short {clean_pair}" if ("long" in sides and "short" in sides) else (f"Short {clean_pair}" if "short" in sides else f"Buy {clean_pair}")
    size_part = f"{int(round(default_size_pct))}% at {eff_lev:.1f}x".replace(".0x", "x") if eff_lev > 1.05 else f"{int(round(default_size_pct))}%"
    order_sub_parts = [size_part]
    if hold_bars:
        order_sub_parts.append(f"{hold_bars} bars")
    if eff_maker_bps != eff_taker_bps:
        order_sub_parts.append(f"{eff_maker_bps:g}/{eff_taker_bps:g} bps")
    elif eff_taker_bps > 0:
        order_sub_parts.append(f"{eff_taker_bps:g} bps")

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
        fee_bps=eff_taker_bps,
        maker_fee_bps=eff_maker_bps,
        taker_fee_bps=eff_taker_bps,
        slippage_bps=slippage_bps,
        leverage=default_leverage,
        funding_rate_bps=const_funding_bps,
        funding_interval_hours=funding_interval_hours,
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
