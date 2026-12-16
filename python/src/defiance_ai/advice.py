"""What a caller can do about a refused request: the API body alone often does not say."""
from __future__ import annotations

import email.utils
import math
import re
import time
from typing import Any


def retry_after_milliseconds(value: str | None, now_ms: float | None = None) -> int | None:
    """Retry-After as milliseconds: a number of seconds or an HTTP date."""
    text = (value or "").strip()
    if not text:
        return None
    if re.fullmatch(r"\d+", text):
        return int(text) * 1000
    try:
        when = email.utils.parsedate_to_datetime(text)
    except (TypeError, ValueError):
        return None
    if when is None:
        return None
    now = time.time() * 1000 if now_ms is None else now_ms
    return max(0, int(when.timestamp() * 1000 - now))


def is_empty_error_body(body: Any) -> bool:
    """True for a reply that names no reason: Studio answered some refusals with a bare ``{}`` before Dec 10, 2026."""
    if body is None:
        return True
    if isinstance(body, str):
        return body.strip() == ""
    return isinstance(body, dict) and not body


def error_advice(status: int, body: Any, retry_after: str | None) -> dict[str, Any]:
    """``{"hint": ..., "retry_after_ms": ...}``, each only when there is something to say."""
    wait_ms = retry_after_milliseconds(retry_after)
    wait = "about a minute" if wait_ms is None else f"{max(1, math.ceil(wait_ms / 1000))} seconds"
    code = body.get("code") if isinstance(body, dict) and isinstance(body.get("code"), str) else None
    hint = None
    if status == 401:
        hint = ("The guest allowance for this Studio research feature is used up. Use a wallet session to continue."
                if code == "ai_sign_in" else
                "This request needs a valid wallet session. It is missing, expired (sessions last 7 days) or was opened for a different origin.")
    elif status == 429:
        hint = ("The daily limit is used up; it resets at 00:00 UTC." if code in ("daily_limit", "daily_budget_exceeded") else
                f"Rate limited. Wait {wait} before retrying, and space out further calls; guests have lower limits than a wallet session.")
    elif is_empty_error_body(body):
        if status in (502, 503, 504):
            hint = f"The service was busy or the request too heavy, and it gave no reason. Retry in {wait}; for a backtest, a shorter window or fewer markets also helps."
        elif status in (400, 422):
            hint = ("The API refused the request without a reason. For a FlowGraph, check each node type against the flow catalog "
                    "and that edges join an 'out' port to an 'in' port.")
    out: dict[str, Any] = {}
    if hint:
        out["hint"] = hint
    if wait_ms is not None:
        out["retry_after_ms"] = wait_ms
    return out
