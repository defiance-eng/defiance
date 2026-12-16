"""Checks for the live Studio actions people get wrong most often.

Studio previews each action and the person must approve the preview before anything moves; these checks only catch a
malformed request before it is sent. Build ``amountUnits`` with ``parse_usdc_units(12)``, which gives ``"12000000"``.
"""
from __future__ import annotations

import math
import re
from typing import Any

_VENUES = {"hyperliquid", "lighter", "polymarket"}


def _positive(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) and value > 0


def _text(params: dict[str, Any], key: str) -> bool:
    return isinstance(params.get(key), str) and params[key].strip() != ""


def check_live_action(params: dict[str, Any]) -> list[str]:
    """Problems with a live action's fields; empty when it may be sent for a preview."""
    p, problems = params, []

    def need(ok: bool, message: str) -> None:
        if not ok:
            problems.append(message)

    action = p.get("action")
    if action == "execute_live":
        need(p.get("venue") in _VENUES | {"defiance", "auto"}, "venue must be a live venue or 'auto'")
        need(_text(p, "instrument"), "instrument is required, for example 'BTC'")
        need(p.get("side") in ("buy", "sell"), "side must be 'buy' or 'sell'")
        need(_positive(p.get("notionalUsd")), "notionalUsd must be a positive number of US dollars")
        need(p.get("limitPrice") is None or _positive(p.get("limitPrice")), "limitPrice must be positive")
        need(p.get("maxNotionalUsd") is None or _positive(p.get("maxNotionalUsd")), "maxNotionalUsd must be positive")
    elif action == "close_position":
        need(p.get("venue") in _VENUES, "venue must be hyperliquid, lighter or polymarket (Defiance positions close from their run)")
        need(_text(p, "instrument"), "instrument is required")
        need(p.get("side") in ("long", "short"), "side is the open position: 'long' or 'short', not 'buy' or 'sell'")
        need(_positive(p.get("notionalUsd")), "notionalUsd must be the position's size in US dollars")
        fraction = p.get("closeFraction")
        need(fraction is None or (_positive(fraction) and 0.1 <= fraction <= 1), "closeFraction must be from 0.1 to 1; omit it for a full close")
    elif action == "cancel_live":
        need(p.get("venue") in _VENUES, "venue must be hyperliquid, lighter or polymarket")
        need(_text(p, "instrument"), "instrument is required: the venue finds the order's market by it")
        need(_text(p, "orderId"), "orderId must be a string; write numeric order IDs as strings")
    elif action == "route_agent_capital":
        need(p.get("venue") in _VENUES, "venue must be hyperliquid, lighter or polymarket")
        units = p.get("amountUnits")
        need(isinstance(units, str) and re.fullmatch(r"[1-9]\d{6,13}", units) is not None and int(units) <= 10**12,
             "amountUnits must be USDC with 6 decimals as an integer string from $1 to $1,000,000: parse_usdc_units(12) gives '12000000'")
    else:
        problems.append("unknown action")
    return problems


def live_action_body(params: dict[str, Any]) -> dict[str, Any]:
    """The fields to send for a preview. Raises ValueError naming every problem."""
    problems = check_live_action(params)
    if problems:
        raise ValueError(f"Invalid {params.get('action')}: {'; '.join(problems)}")
    return dict(params)
