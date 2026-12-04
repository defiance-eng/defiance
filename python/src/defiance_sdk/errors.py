"""Error types for the Defiance Python SDK."""
from __future__ import annotations

from typing import Any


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
        detail = message or f"Defiance request failed (HTTP {status})"
        super().__init__(detail)
