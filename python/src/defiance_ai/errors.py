"""Error types for the Defiance Python SDK."""
from __future__ import annotations

from typing import Any

from .advice import error_advice


class DefianceApiError(Exception):
    """Preserves HTTP status, parsed response body, and Retry-After for caller-controlled recovery."""

    def __init__(
        self,
        status: int,
        body: Any,
        retry_after: str | None = None,
        message: str | None = None,
    ) -> None:
        self.status = status
        self.body = body
        self.retry_after = retry_after
        reply = body if isinstance(body, dict) else {}
        reason = next((v for v in (reply.get("message"), reply.get("error")) if isinstance(v, str) and v.strip()), None)
        #: The reply's own ``code`` and reason; Studio sends them on refusals since Dec 10, 2026.
        self.code: str | None = reply.get("code") if isinstance(reply.get("code"), str) else None
        self.reason: str | None = reason
        advice = error_advice(status, body, retry_after)
        #: What to do about it when the reply does not say: an expired session, a used-up allowance, a rate limit.
        self.hint: str | None = advice.get("hint")
        #: Milliseconds to wait before retrying, from Retry-After.
        self.retry_after_ms: int | None = advice.get("retry_after_ms")
        detail = message or f"Defiance request failed (HTTP {status})" + (f": {reason[:300]}" if reason else "")
        super().__init__(detail)
