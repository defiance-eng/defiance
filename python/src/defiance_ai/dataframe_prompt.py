from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Any, Callable, Sequence


@dataclass(frozen=True)
class PromptCondition:
    observable: str
    operator: str
    threshold: float | None = None
    rhs_observable: str | None = None


@dataclass(frozen=True)
class PromptEntryRule:
    side: str
    match_all: bool
    conditions: tuple[PromptCondition, ...]


@dataclass(frozen=True)
class CompiledPromptPlan:
    prompt: str
    summary: str
    entry_rules: tuple[PromptEntryRule, ...]
    exit_conditions: tuple[PromptCondition, ...]
    exit_match_all: bool = True
    signal_column: str | None = None
    leverage: float | None = None
    leverage_column: str | None = None
    size_pct: float | None = None
    size_usd: float | None = None
    fee_bps: float | None = None
    maker_fee_bps: float | None = None
    taker_fee_bps: float | None = None
    slippage_bps: float | None = None
    funding_rate_bps: float | None = None
    funding_rate_column: str | None = None
    funding_interval_hours: float | None = None
    stop_loss_pct: float | None = None
    stop_loss_atr: float | None = None
    take_profit_pct: float | None = None
    take_profit_atr: float | None = None
    trailing_stop_pct: float | None = None
    trailing_stop_atr: float | None = None
    breakeven_trigger_pct: float | None = None
    take_profit_targets: tuple[dict[str, Any], ...] = field(default_factory=tuple)
    hold_bars: int | None = None
    entry_order_type: str | None = None
    derived_columns: tuple[str, ...] = field(default_factory=tuple)


_OP_PATTERNS: tuple[tuple[str, str], ...] = (
    ("crosses above", "cross_above"),
    ("cross above", "cross_above"),
    ("crosses over", "cross_above"),
    ("crosses below", "cross_below"),
    ("cross below", "cross_below"),
    ("crosses under", "cross_below"),
    (">=", ">="),
    ("<=", "<="),
    ("at least", ">="),
    ("at most", "<="),
    ("greater than", ">"),
    ("less than", "<"),
    ("drops below", "<"),
    ("falls below", "<"),
    ("rises above", ">"),
    ("breaks above", ">"),
    ("above", ">"),
    ("below", "<"),
    ("over", ">"),
    ("under", "<"),
    (">", ">"),
    ("<", "<"),
)


def _norm_key(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


def _extract_number_at(s: str) -> tuple[float, int] | None:
    m = re.match(r"\s*([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)", s)
    if not m:
        return None
    v = float(m.group(1).replace(",", ""))
    return (v, m.end()) if math.isfinite(v) else None


def _available_columns(bars: Sequence[Any]) -> list[str]:
    cols = ["open", "high", "low", "close", "volume"]
    seen = {key for bar in bars for key in bar.features}
    return cols + sorted(seen)


def _match_column(raw: str, columns: Sequence[str]) -> str | None:
    cleaned = raw.strip().strip("(),.;")
    if not cleaned:
        return None
    if cleaned.lower() == "price":
        return "close"
    if cleaned in columns:
        return cleaned
    target = _norm_key(cleaned)
    matches = [c for c in columns if target and _norm_key(c) == target]
    return matches[0] if len(matches) == 1 else None


def _parse_derived(raw: str, columns: Sequence[str]) -> str | None:
    cleaned = raw.strip().strip(",.;")
    for c in columns:
        if c.lower() == cleaned.lower():
            return c
    low = cleaned.lower()
    for prefixes, default_n, key in (
        (("rsi",), 14, "__rsi_"),
        (("sma",), 20, "__sma_"),
        (("ema",), 20, "__ema_"),
        (("ret", "return", "mom"), 1, "__ret_"),
        (("zscore", "z_score", "z-score", "bb_z"), 20, "__zscore_"),
        (("vol_z", "volz"), 20, "__vol_z_"),
    ):
        for p in prefixes:
            if low == p:
                return f"{key}{default_n}"
            m = re.match(rf"^{re.escape(p)}(?:\((\d+)\)|_?(\d+))$", low)
            if m:
                n = int(m.group(1) or m.group(2))
                if 1 <= n <= 500:
                    return f"{key}{n}"
    return _match_column(cleaned, columns)


def _find_pct_after(lower: str, phrases: Sequence[str]) -> float | None:
    for p in phrases:
        pos = lower.find(p)
        if pos == -1:
            continue
        after = re.sub(r"^\s*(?:of|by|at|to|:)?\s*", "", lower[pos + len(p) :])
        num = _extract_number_at(after)
        if not num:
            continue
        tail = after[num[1] :].lstrip()
        if tail.startswith("%") or re.match(r"^(?:pct|percent)\b", tail):
            return abs(num[0])
    return None


def _find_atr_after(lower: str, phrases: Sequence[str]) -> float | None:
    for p in phrases:
        pos = lower.find(p)
        if pos == -1:
            continue
        after = re.sub(r"^\s*(?:of|by|at)?\s*", "", lower[pos + len(p) :])
        num = _extract_number_at(after)
        if not num:
            continue
        tail = re.sub(r"^x\s*", "", after[num[1] :].lstrip())
        if tail.startswith("atr"):
            return abs(num[0])
    return None


def _find_pct_before(lower: str, kw: str) -> float | None:
    m = re.search(rf"([+-]?\d+(?:\.\d+)?)\s*(?:%|pct|percent)\s+{re.escape(kw)}", lower)
    return abs(float(m.group(1))) if m else None


def _find_atr_before(lower: str, kw: str) -> float | None:
    m = re.search(rf"([+-]?\d+(?:\.\d+)?)\s*x?\s*atr\s+{re.escape(kw)}", lower)
    return abs(float(m.group(1))) if m else None


def _find_bps(lower: str, keywords: Sequence[str]) -> float | None:
    for kw in keywords:
        esc = re.escape(kw)
        m1 = re.search(rf"([+-]?\d+(?:\.\d+)?)\s*bps?\s+{esc}", lower)
        if m1:
            return float(m1.group(1))
        m2 = re.search(rf"{esc}\s*(?:of|at|:)?\s*([+-]?\d+(?:\.\d+)?)\s*bps?", lower)
        if m2:
            return float(m2.group(1))
    return None


def _parse_targets(lower: str) -> list[dict[str, Any]]:
    targets: list[dict[str, Any]] = []
    for m in re.finditer(r"(\d+(?:\.\d+)?)\s*%\s+at\s+\+?(\d+(?:\.\d+)?)\s*%", lower):
        close_pct = float(m.group(1))
        profit_pct = float(m.group(2))
        if not (0 < close_pct <= 100 and profit_pct > 0):
            raise ValueError("Invalid take-profit target.")
        before = lower[: m.start()]
        clause_before = re.split(r"[,;]", before)[-1]
        if re.search(r"breakeven|break even|stop|leverage", clause_before):
            continue
        after_clause = re.split(r"[,;]", lower[m.end() : m.end() + 64])[0]
        targets.append(
            {
                "profit_pct": profit_pct,
                "close_pct": close_pct,
                "of_initial": True,
                "move_stop_to_breakeven": bool(re.search(r"breakeven|break[- ]even", after_clause)),
                "activate_trailing_stop": bool(re.search(r"(?:activate|enable|start)\s+trail", after_clause)),
                "fee_tier": "maker",
                "reason": f"TP{len(targets) + 1} hit",
            }
        )
    return targets


def _parse_condition(fragment: str, columns: Sequence[str]) -> PromptCondition | None:
    cleaned = fragment.strip()
    if not cleaned:
        return None
    lower = cleaned.lower()
    for sym, op in _OP_PATTERNS:
        pos = lower.find(sym)
        if pos == -1:
            continue
        lhs_tokens = cleaned[:pos].strip().split()
        obs = None
        for k in range(min(3, len(lhs_tokens)), 0, -1):
            obs = _parse_derived(" ".join(lhs_tokens[-k:]), columns)
            if obs:
                break
        if not obs:
            continue
        rhs_raw = cleaned[pos + len(sym) :].strip()
        num = _extract_number_at(rhs_raw)
        if num:
            return PromptCondition(observable=obs, operator=op, threshold=num[0])
        rhs_tokens = rhs_raw.split()
        for k in range(min(2, len(rhs_tokens)), 0, -1):
            robs = _parse_derived(" ".join(rhs_tokens[:k]), columns)
            if robs:
                return PromptCondition(observable=obs, operator=op, rhs_observable=robs)
    for w in ("drop", "dip", "drawdown", "selloff", "pullback", "crash"):
        if w in lower:
            pct = _find_pct_before(lower, w) or _find_pct_after(lower, (w, "drops", "dips", "falls"))
            if pct is not None:
                return PromptCondition(observable="__ret_1", operator="<=", threshold=-abs(pct))
    for w in ("rally", "spike", "pump", "surge", "gain", "breakout"):
        if w in lower:
            pct = _find_pct_before(lower, w) or _find_pct_after(lower, (w, "rises", "jumps", "surges"))
            if pct is not None:
                return PromptCondition(observable="__ret_1", operator=">=", threshold=abs(pct))
    return None


def _infer_side(text: str) -> str:
    low = text.lower()
    short_i = min((low.find(w) for w in ("short", "sell", "fade") if w in low), default=10**9)
    long_i = min((low.find(w) for w in ("long", "buy") if w in low), default=10**9)
    return "short" if short_i < long_i else "long"


def _fmt_obs(obs: str) -> str:
    if obs.startswith("__rsi_"):
        return f"RSI({obs[6:]})"
    if obs.startswith("__sma_"):
        return f"SMA({obs[6:]})"
    if obs.startswith("__ema_"):
        return f"EMA({obs[6:]})"
    if obs.startswith("__ret_"):
        return f"Return({obs[6:]})%"
    if obs.startswith("__zscore_"):
        return f"Z-Score({obs[9:]})"
    if obs.startswith("__vol_z_"):
        return f"Vol Z({obs[8:]})"
    return obs


def compile_dataframe_prompt(bars: Sequence[Any], prompt: str) -> CompiledPromptPlan:
    trimmed = prompt.strip().replace("×", "x").replace("≥", ">=").replace("≤", "<=")
    if not trimmed:
        raise ValueError("prompt must not be empty.")
    columns = _available_columns(bars)
    lower = trimmed.lower()
    diffs = sorted(bars[i].ts - bars[i - 1].ts for i in range(1, len(bars)))
    bar_ms = max(1000, diffs[len(diffs) // 2] if diffs else 3_600_000)

    leverage: float | None = None
    leverage_column: str | None = None
    m_lc = re.search(r"leverage\s+from\s+([a-z0-9_.-]+)", trimmed, re.I)
    if m_lc:
        leverage_column = _match_column(m_lc.group(1), columns)
        if not leverage_column:
            raise ValueError(f"Unknown leverage column {m_lc.group(1)}")
    else:
        multiplier = re.search(r"([+-]?\d+(?:\.\d+)?)\s*x(?![a-z0-9]|\s*atr)", lower)
        multiplier = multiplier or re.search(r"leverage\s*(?:of|at|:)?\s*([+-]?\d+(?:\.\d+)?)", lower)
        if multiplier:
            leverage = float(multiplier.group(1))
            if not 0.1 <= leverage <= 200:
                raise ValueError("Leverage must be between 0.1 and 200.")

    size_pct = _find_pct_after(lower, ("size ", "margin ", "position size "))
    if size_pct is None:
        size_pct = _find_pct_before(lower, "size") or _find_pct_before(lower, "margin")
    if size_pct is not None and not 0.01 <= size_pct <= 100:
        raise ValueError("Invalid margin percentage.")
    m_usd = re.search(r"\$\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?", lower)
    size_usd = float(re.sub(r"[$,\s]", "", m_usd.group(0))) if m_usd else None

    if size_usd is not None and not size_usd > 0:
        raise ValueError("Invalid margin amount.")
    maker_fee_bps = _find_bps(lower, ("maker fee", "maker"))
    taker_fee_bps = _find_bps(lower, ("taker fee", "taker"))
    fee_bps = _find_bps(lower, ("fees", "fee", "cost")) if maker_fee_bps is None and taker_fee_bps is None else None
    slippage_bps = _find_bps(lower, ("slippage", "slip"))
    cadence = re.search(r"(\d+(?:\.\d+)?)\s*-?(?:h|hours?|hrs?)\s+funding\b", lower)
    recurring = re.search(r"\bfunding(?:\s+rate)?(?:\s+from\s+[\w.-]+)?(?:\s+[+-]?\d+(?:\.\d+)?\s*bps?)?\s+every\s+(\d+(?:\.\d+)?)\s*(?:h|hours?|hrs?)\b", lower)
    rate_text = lower.replace(cadence.group(), "funding", 1) if cadence else lower
    funding_rate_bps = _find_bps(rate_text, ("hourly funding", "funding rate", "funding"))
    if cadence and recurring and float(cadence.group(1)) != float(recurring.group(1)):
        raise ValueError("Conflicting funding intervals.")
    interval = cadence or recurring
    funding_interval_hours = float(interval.group(1)) if interval else (1.0 if "hourly funding" in lower else None)
    funding_rate_column: str | None = None
    m_fc = re.search(r"funding(?:\s+rate)?\s+from\s+([a-z0-9_.-]+)", trimmed, re.I)
    if m_fc:
        funding_rate_column = _match_column(m_fc.group(1), columns)
        if not funding_rate_column:
            raise ValueError(f"Unknown funding column {m_fc.group(1)}")
    elif funding_rate_bps is None and (re.search(r"(?:with|include)\s+funding\b", lower) or interval or funding_interval_hours is not None):
        funding_rate_column = _match_column("funding_rate", columns) or _match_column("funding", columns)
        if not funding_rate_column:
            raise ValueError("Specify a funding rate in bps or an available funding column.")

    trailing_stop_pct = _find_pct_after(lower, ("trailing stop", "trail remaining", "trail runner", "trail by", "trail")) or _find_pct_before(lower, "trailing stop") or _find_pct_before(lower, "trailing")
    trailing_stop_atr = _find_atr_after(lower, ("trailing stop", "trail by", "trail")) or _find_atr_before(lower, "trailing stop") or _find_atr_before(lower, "trailing")
    breakeven_trigger_pct = _find_pct_after(lower, ("breakeven at", "break even at", "move stop to breakeven at"))
    stop_loss_pct = _find_pct_after(lower, ("stop loss", "stop-loss", "sl")) or _find_pct_before(lower, "stop loss") or _find_pct_before(lower, "sl")
    stop_loss_atr = _find_atr_after(lower, ("stop loss", "stop-loss", "sl", "stop")) or _find_atr_before(lower, "stop loss") or _find_atr_before(lower, "stop")
    take_profit_pct = _find_pct_after(lower, ("take profit", "take-profit", "tp ")) or _find_pct_before(lower, "take profit") or _find_pct_before(lower, "tp")
    take_profit_atr = _find_atr_after(lower, ("take profit", "take-profit", "tp")) or _find_atr_before(lower, "take profit")
    targets = _parse_targets(lower)

    hold_bars: int | None = None
    m_h = re.search(r"\bhold(?:ing)?\s+(?:for\s+)?(\d+(?:\.\d+)?)\s*(days?|d\b|hours?|hrs?|h\b|weeks?|w\b|minutes?|mins?|m\b|seconds?|secs?|s\b|bars?)?", lower)
    if m_h:
        n = float(m_h.group(1))
        if n <= 0:
            raise ValueError("Hold duration must be positive.")
        u = (m_h.group(2) or "bars").lower()
        if u.startswith("d"):
            hold_bars = max(1, math.floor((n * 86_400_000) / bar_ms + 0.5))
        elif u.startswith("h"):
            hold_bars = max(1, math.floor((n * 3_600_000) / bar_ms + 0.5))
        elif u.startswith("w"):
            hold_bars = max(1, math.floor((n * 7 * 86_400_000) / bar_ms + 0.5))
        else:
            multiplier = 60_000 if u.startswith("m") else 1000 if u.startswith("s") else bar_ms
            hold_bars = max(1, math.floor(n * multiplier / bar_ms + 0.5))

    entry_order_type = "limit" if re.search(r"limit order|limit entry|maker entry", lower) else None

    entry_seg = trimmed
    exit_conditions: list[PromptCondition] = []
    exit_match_all = True
    for kw in ("close when ", "exit when ", "flatten when ", "close if ", "exit if ", "stop if ", "stop when "):
        pos = entry_seg.lower().find(kw)
        if pos == -1:
            continue
        after = entry_seg[pos + len(kw) :]
        parts = re.split(r"[,;]", after)
        exit_match_all = not re.search(r"\bor\b", parts[0], re.I)
        if not exit_match_all and re.search(r"\band\b|&", parts[0], re.I):
            raise ValueError("Use either AND or OR in an exit rule.")
        for part in re.split(r"\s+(?:and|or)\s+|\s*&\s*", parts[0], flags=re.I):
            c = _parse_condition(part, columns)
            if not c:
                raise ValueError(f"Unsupported exit condition {part}")
            exit_conditions.append(c)
        entry_seg = f"{entry_seg[:pos].strip()} {','.join(parts[1:])}"

    entry_rules: list[PromptEntryRule] = []
    signal_column: str | None = None
    for raw_seg in re.split(r"[,;]", entry_seg):
        seg = raw_seg.strip()
        if not seg:
            continue
        s_low = seg.lower()
        if re.search(r"scale out|trail|stop loss|take profit|funding|fee|breakeven|^hold\b", s_low) and not re.search(r"\b(?:when|if|after)\b", s_low):
            continue
        side = _infer_side(seg)
        m_body = re.search(r"\b(?:when|if|after)\s+(.+)$", seg, re.I)
        body = m_body.group(1) if m_body else seg
        match_all = not (re.search(r"\bor\b", body, re.I) and not re.search(r"\band\b", body, re.I))
        if re.search(r"\bor\b", body, re.I) and re.search(r"\band\b|&", body, re.I):
            raise ValueError("Use either AND or OR in an entry rule.")
        parts = re.split(r"\s+and\s+|\s*&\s*" if match_all else r"\s+or\s+", body, flags=re.I)
        conds = []
        for part in parts:
            c = _parse_condition(part, columns)
            if c:
                conds.append(c)
            elif (re.search(r"[<>=]|\b(?:above|below|cross(?:es)?|greater|less|over|under)\b", part, re.I)
                  or (m_body and not re.search(r"^\s*(?:hold(?:ing)?|trail|size|scale out|stop loss|take profit|move stop)\b", part, re.I))):
                raise ValueError(f"Unsupported entry condition {part}")
        if conds:
            entry_rules.append(PromptEntryRule(side=side, match_all=match_all, conditions=tuple(conds)))

    if not entry_rules:
        for cand in ("signal", "sig", "side", "direction", "action"):
            col = _match_column(cand, columns)
            if col and (col.lower() in lower or "signal" in lower):
                signal_column = col
                break

    if signal_column is not None and exit_conditions:
        raise ValueError("Use an entry rule with explicit exit conditions.")
    if not entry_rules and signal_column is None:
        raise ValueError(
            f"Could not compile an entry rule from prompt. Available dataframe columns: [{', '.join(columns)}]."
        )

    derived: list[str] = []
    for c in [*(c for r in entry_rules for c in r.conditions), *exit_conditions]:
        for obs in (c.observable, c.rhs_observable):
            if obs and obs.startswith("__") and obs not in derived:
                derived.append(obs)

    summary_parts: list[str] = []
    if signal_column:
        summary_parts.append(f"Trades {signal_column} signals")
    else:
        for r in entry_rules:
            joiner = " and " if r.match_all else " or "
            expr = joiner.join(
                f"{_fmt_obs(c.observable)} {c.operator} {_fmt_obs(c.rhs_observable) if c.rhs_observable else c.threshold}"
                for c in r.conditions
            )
            summary_parts.append(f"{'Long' if r.side == 'long' else 'Short'} when {expr}")
    if leverage is not None:
        summary_parts.append(f"at {leverage}x leverage")
    if targets:
        summary_parts.append(f"with {len(targets)} partial TP targets")
    if trailing_stop_pct is not None:
        summary_parts.append(f"and {trailing_stop_pct}% trailing stop")
    elif hold_bars is not None:
        summary_parts.append(f"holding {hold_bars} bars")

    return CompiledPromptPlan(
        prompt=prompt.strip(),
        summary=", ".join(summary_parts),
        entry_rules=tuple(entry_rules),
        exit_conditions=tuple(exit_conditions),
        exit_match_all=exit_match_all,
        signal_column=signal_column,
        leverage=leverage,
        leverage_column=leverage_column,
        size_pct=size_pct,
        size_usd=size_usd,
        fee_bps=fee_bps,
        maker_fee_bps=maker_fee_bps,
        taker_fee_bps=taker_fee_bps,
        slippage_bps=slippage_bps,
        funding_rate_bps=funding_rate_bps,
        funding_rate_column=funding_rate_column,
        funding_interval_hours=funding_interval_hours,
        stop_loss_pct=stop_loss_pct,
        stop_loss_atr=stop_loss_atr,
        take_profit_pct=take_profit_pct,
        take_profit_atr=take_profit_atr,
        trailing_stop_pct=trailing_stop_pct,
        trailing_stop_atr=trailing_stop_atr,
        breakeven_trigger_pct=breakeven_trigger_pct,
        take_profit_targets=tuple(targets),
        hold_bars=hold_bars,
        entry_order_type=entry_order_type,
        derived_columns=tuple(derived),
    )


def build_prompt_strategy(bars: Sequence[Any], plan: CompiledPromptPlan) -> Callable[[Any, Any], Any]:
    n = len(bars)
    derived: dict[str, list[float | None]] = {}
    for name in plan.derived_columns:
        arr: list[float | None] = [None] * n
        if name.startswith("__ret_"):
            w = max(1, int(name[6:]))
            for i in range(w, n):
                prev = bars[i - w].close
                if prev > 0:
                    arr[i] = ((bars[i].close - prev) / prev) * 100.0
        elif name.startswith("__sma_"):
            w = max(1, int(name[6:]))
            s = 0.0
            for i in range(n):
                s += bars[i].close
                if i >= w:
                    s -= bars[i - w].close
                if i + 1 >= w:
                    arr[i] = s / w
        elif name.startswith("__ema_"):
            w = max(1, int(name[6:]))
            k = 2.0 / (w + 1)
            ema = bars[0].close
            for i in range(n):
                ema = bars[0].close if i == 0 else bars[i].close * k + ema * (1.0 - k)
                if i + 1 >= w:
                    arr[i] = ema
        elif name.startswith("__rsi_"):
            w = max(1, int(name[6:]))
            if n > w:
                g = l = 0.0
                for i in range(1, w + 1):
                    d = bars[i].close - bars[i - 1].close
                    if d >= 0:
                        g += d
                    else:
                        l += -d
                ag, al = g / w, l / w
                arr[w] = 100.0 if al <= 1e-12 else 100.0 - 100.0 / (1.0 + ag / al)
                for i in range(w + 1, n):
                    d = bars[i].close - bars[i - 1].close
                    ag = (ag * (w - 1) + max(0.0, d)) / w
                    al = (al * (w - 1) + max(0.0, -d)) / w
                    arr[i] = 100.0 if al <= 1e-12 else 100.0 - 100.0 / (1.0 + ag / al)
        elif name.startswith(("__zscore_", "__vol_z_")):
            is_vol = name.startswith("__vol_z_")
            w = max(2, int(name[8 if is_vol else 9 :]))
            for i in range(w - 1, n):
                vals = [bars[j].volume if is_vol else bars[j].close for j in range(i + 1 - w, i + 1)]
                mean = sum(vals) / w
                sd = math.sqrt(sum((v - mean) ** 2 for v in vals) / w)
                if sd > 1e-12:
                    arr[i] = (vals[-1] - mean) / sd
        derived[name] = arr

    def read_obs(bar: Any, idx: int, obs: str) -> float | None:
        if obs in derived:
            return derived[obs][idx]
        if obs in ("open", "high", "low", "close", "volume"):
            return float(getattr(bar, obs))
        raw = bar.features.get(obs)
        if isinstance(raw, (int, float)) and not isinstance(raw, bool) and math.isfinite(raw):
            return float(raw)
        if isinstance(raw, str) and raw.strip():
            try:
                v = float(raw.strip())
                return v if math.isfinite(v) else None
            except ValueError:
                return None
        return None

    def eval_cond(c: PromptCondition, bar: Any, ctx: Any) -> bool:
        cur = read_obs(bar, ctx.index, c.observable)
        if cur is None:
            return False
        prev = read_obs(ctx.prev_bar, ctx.index - 1, c.observable) if ctx.prev_bar is not None else None
        rhs = read_obs(bar, ctx.index, c.rhs_observable) if c.rhs_observable else c.threshold
        if rhs is None:
            return False
        rhs_prev = (
            (read_obs(ctx.prev_bar, ctx.index - 1, c.rhs_observable) if ctx.prev_bar is not None else None)
            if c.rhs_observable
            else c.threshold
        )
        if c.operator == ">":
            return cur > rhs
        if c.operator == ">=":
            return cur >= rhs
        if c.operator == "<":
            return cur < rhs
        if c.operator == "<=":
            return cur <= rhs
        if c.operator == "cross_above":
            return prev is not None and rhs_prev is not None and prev <= rhs_prev and cur > rhs
        if c.operator == "cross_below":
            return prev is not None and rhs_prev is not None and prev >= rhs_prev and cur < rhs
        return False

    def _strategy(bar: Any, ctx: Any) -> Any:
        if ctx.position is not None and plan.exit_conditions:
            combine = all if plan.exit_match_all else any
            if combine(eval_cond(c, bar, ctx) for c in plan.exit_conditions):
                return {"side": "close", "reason": "Prompt exit condition"}
        for r in plan.entry_rules:
            hit = (
                all(eval_cond(c, bar, ctx) for c in r.conditions)
                if r.match_all
                else any(eval_cond(c, bar, ctx) for c in r.conditions)
            )
            if hit:
                order: dict[str, Any] = {"side": r.side, "reason": plan.summary}
                if plan.entry_order_type:
                    order["order_type"] = plan.entry_order_type
                return order
        return None

    return _strategy
