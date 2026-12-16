"""Sync and async helpers for Studio's saved-strategy workspace, tested strategies, and HTML reports."""
from __future__ import annotations

import asyncio
from collections.abc import Mapping
import re
import time
from typing import TYPE_CHECKING, Any

# Studio caches the workspace for up to 15 seconds, so a write can stay invisible to a read that long.
_REPLAY_SETTLE_SECONDS = 16.0

if TYPE_CHECKING:
    from .client import AsyncDefianceClient, DefianceClient

_SAFE_REPORT_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,120}$")


def _validate_report_id(report_id: str) -> str:
    if not isinstance(report_id, str) or not _SAFE_REPORT_ID_RE.match(report_id):
        raise ValueError(
            "Invalid strategy report id: expected 1..120 characters from [A-Za-z0-9._-]"
        )
    return report_id


def _validate_after(after: int | None) -> int | None:
    if after is None:
        return None
    if isinstance(after, bool) or not isinstance(after, int) or after < 0:
        raise ValueError("after must be a non-negative integer")
    return after


def _build_chat_edit_body(
    strategy_id: str,
    prompt: str,
    *,
    ai_provider: str | None = None,
    ai_model: str | None = None,
    cost_bps: float | None = None,
    request_replay: bool | None = None,
) -> dict[str, Any]:
    body: dict[str, Any] = {
        "action": "chat_edit",
        "strategyId": strategy_id,
        "prompt": prompt,
    }
    if ai_provider is not None:
        body["aiProvider"] = ai_provider
    if ai_model is not None:
        body["aiModel"] = ai_model
    if cost_bps is not None:
        body["costBps"] = cost_bps
    if request_replay is not None:
        body["requestReplay"] = request_replay
    return body


def _build_run_backtest_body(
    strategy_id: str,
    *,
    prompt: str | None = None,
    ai_provider: str | None = None,
    ai_model: str | None = None,
    cost_bps: float | None = None,
    request_replay: bool | None = None,
) -> dict[str, Any]:
    body: dict[str, Any] = {
        "action": "run_backtest",
        "strategyId": strategy_id,
    }
    if prompt is not None:
        body["prompt"] = prompt
    if ai_provider is not None:
        body["aiProvider"] = ai_provider
    if ai_model is not None:
        body["aiModel"] = ai_model
    if cost_bps is not None:
        body["costBps"] = cost_bps
    if request_replay is not None:
        body["requestReplay"] = request_replay
    return body


class StrategiesClient:
    """Synchronous helpers for saved Studio strategies, versioned backtests, tested storage, and HTML reports."""

    def __init__(self, client: DefianceClient) -> None:
        self._client = client

    def workspace(self, *, timeout: float | None = None) -> Any:
        """Read the account's full strategy workspace (`GET /api/dee/strategies/`)."""
        return self._client.studio.request("GET", "/api/dee/strategies/", timeout=timeout)

    def shelf(self, *, timeout: float | None = None) -> Any:
        """Read only the account's saved strategy shelf (`GET /api/dee/strategies/?view=shelf`)."""
        return self._client.studio.request(
            "GET", "/api/dee/strategies/", query={"view": "shelf"}, timeout=timeout
        )

    def create_draft(self, prompt: str, *, timeout: float | None = None) -> Any:
        """Create a new owned strategy draft from a prompt (`create_draft`, HTTP 201)."""
        return self._client.studio.request(
            "POST",
            "/api/dee/strategies/",
            body={"action": "create_draft", "prompt": prompt},
            timeout=timeout,
        )

    def chat_edit(
        self,
        strategy_id: str,
        prompt: str,
        *,
        ai_provider: str | None = None,
        ai_model: str | None = None,
        cost_bps: float | None = None,
        request_replay: bool | None = None,
        timeout: float | None = None,
    ) -> Any:
        """Edit an existing strategy via chat (`chat_edit`)."""
        body = _build_chat_edit_body(
            strategy_id,
            prompt,
            ai_provider=ai_provider,
            ai_model=ai_model,
            cost_bps=cost_bps,
            request_replay=request_replay,
        )
        return self._client.studio.request(
            "POST", "/api/dee/strategies/", body=body, timeout=timeout
        )

    def run_backtest(
        self,
        strategy_id: str,
        *,
        prompt: str | None = None,
        ai_provider: str | None = None,
        ai_model: str | None = None,
        cost_bps: float | None = None,
        request_replay: bool | None = None,
        timeout: float | None = None,
    ) -> Any:
        """Attach a `replayJob` to the strategy's active version (`run_backtest`).

        Studio submits the job to the research worker lazily on the first `replay_status` /
        `wait_for_replay` call.
        """
        body = _build_run_backtest_body(
            strategy_id,
            prompt=prompt,
            ai_provider=ai_provider,
            ai_model=ai_model,
            cost_bps=cost_bps,
            request_replay=request_replay,
        )
        return self._client.studio.request(
            "POST", "/api/dee/strategies/", body=body, timeout=timeout
        )

    def replay_status(
        self,
        strategy_id: str,
        version: str,
        *,
        timeout: float | None = None,
    ) -> Any:
        """Submit (if not yet queued) and read status for a version's replay (`strategy_replay_status`)."""
        return self._client.studio.request(
            "POST",
            "/api/dee/strategies/",
            body={
                "action": "strategy_replay_status",
                "strategyId": strategy_id,
                "version": version,
            },
            timeout=timeout,
        )

    def wait_for_replay(
        self,
        strategy_id: str,
        version: str,
        *,
        timeout: float = 120.0,
        poll: float = 1.5,
        request_timeout: float | None = None,
    ) -> Any:
        """Submit (if needed) and poll `strategy_replay_status` until no longer `queued`."""
        step = max(0.25, float(poll))
        deadline = time.monotonic() + max(0.0, float(timeout))
        settle_by = min(deadline, time.monotonic() + _REPLAY_SETTLE_SECONDS)

        def read() -> Any:
            # A replay queued a moment ago can read as missing (HTTP 404) while Studio's cache catches up.
            while True:
                try:
                    return self.replay_status(strategy_id, version, timeout=request_timeout)
                except Exception as error:
                    if getattr(error, "status", None) != 404 or time.monotonic() + step > settle_by:
                        raise
                    time.sleep(step)

        current = read()
        while (
            isinstance(current, Mapping)
            and current.get("status") == "queued"
            and time.monotonic() + step <= deadline
        ):
            time.sleep(step)
            current = read()
        return current

    def compare_versions(
        self,
        strategy_id: str,
        *,
        left_version: str | None = None,
        right_version: str | None = None,
        timeout: float | None = None,
    ) -> Any:
        """Compare two versions of a strategy (`compare_versions`; defaults to first vs latest)."""
        body: dict[str, Any] = {"action": "compare_versions", "strategyId": strategy_id}
        if left_version is not None:
            body["leftVersion"] = left_version
        if right_version is not None:
            body["rightVersion"] = right_version
        return self._client.studio.request(
            "POST", "/api/dee/strategies/", body=body, timeout=timeout
        )

    def report_html(self, report_id: str, *, timeout: float | None = None) -> str:
        """Fetch the standalone sandboxed HTML report (`GET /api/dee/strategies/report/?id=...`)."""
        checked = _validate_report_id(report_id)
        return str(
            self._client.studio.request(
                "GET",
                "/api/dee/strategies/report/",
                query={"id": checked},
                accept="text/html",
                timeout=timeout,
            )
        )

    def save_tested(
        self,
        job_id: str,
        *,
        strategy_id: str | None = None,
        name: str | None = None,
        timeout: float | None = None,
    ) -> Any:
        """Save a completed backtest job under the signed-in wallet (`POST /api/dee/tested/`, `save`)."""
        body: dict[str, Any] = {"action": "save", "jobId": job_id}
        if strategy_id is not None:
            body["strategyId"] = strategy_id
        if name is not None:
            body["name"] = name
        return self._client.studio.request("POST", "/api/dee/tested/", body=body, timeout=timeout)

    def list_tested(self, *, after: int | None = None, timeout: float | None = None) -> Any:
        """List up to 24 saved tested strategies starting at `after` (`POST /api/dee/tested/`, `list`)."""
        checked_after = _validate_after(after)
        body: dict[str, Any] = {"action": "list"}
        if checked_after is not None:
            body["after"] = checked_after
        return self._client.studio.request("POST", "/api/dee/tested/", body=body, timeout=timeout)

    def read_tested(self, strategy_id: str, *, timeout: float | None = None) -> Any:
        """Read one saved tested strategy and up to 200 history steps (`POST /api/dee/tested/`, `read`)."""
        return self._client.studio.request(
            "POST",
            "/api/dee/tested/",
            body={"action": "read", "strategyId": strategy_id},
            timeout=timeout,
        )

    def delete_tested(self, strategy_id: str, *, timeout: float | None = None) -> Any:
        """Delete a saved tested strategy (`POST /api/dee/tested/`, `delete`, idempotent)."""
        return self._client.studio.request(
            "POST",
            "/api/dee/tested/",
            body={"action": "delete", "strategyId": strategy_id},
            timeout=timeout,
        )


class AsyncStrategiesClient:
    """Asynchronous helpers for saved Studio strategies, versioned backtests, tested storage, and HTML reports."""

    def __init__(self, client: AsyncDefianceClient) -> None:
        self._client = client

    async def workspace(self, *, timeout: float | None = None) -> Any:
        """Read the account's full strategy workspace (`GET /api/dee/strategies/`)."""
        return await self._client.studio.request("GET", "/api/dee/strategies/", timeout=timeout)

    async def shelf(self, *, timeout: float | None = None) -> Any:
        """Read only the account's saved strategy shelf (`GET /api/dee/strategies/?view=shelf`)."""
        return await self._client.studio.request(
            "GET", "/api/dee/strategies/", query={"view": "shelf"}, timeout=timeout
        )

    async def create_draft(self, prompt: str, *, timeout: float | None = None) -> Any:
        """Create a new owned strategy draft from a prompt (`create_draft`, HTTP 201)."""
        return await self._client.studio.request(
            "POST",
            "/api/dee/strategies/",
            body={"action": "create_draft", "prompt": prompt},
            timeout=timeout,
        )

    async def chat_edit(
        self,
        strategy_id: str,
        prompt: str,
        *,
        ai_provider: str | None = None,
        ai_model: str | None = None,
        cost_bps: float | None = None,
        request_replay: bool | None = None,
        timeout: float | None = None,
    ) -> Any:
        """Edit an existing strategy via chat (`chat_edit`)."""
        body = _build_chat_edit_body(
            strategy_id,
            prompt,
            ai_provider=ai_provider,
            ai_model=ai_model,
            cost_bps=cost_bps,
            request_replay=request_replay,
        )
        return await self._client.studio.request(
            "POST", "/api/dee/strategies/", body=body, timeout=timeout
        )

    async def run_backtest(
        self,
        strategy_id: str,
        *,
        prompt: str | None = None,
        ai_provider: str | None = None,
        ai_model: str | None = None,
        cost_bps: float | None = None,
        request_replay: bool | None = None,
        timeout: float | None = None,
    ) -> Any:
        """Attach a `replayJob` to the strategy's active version (`run_backtest`)."""
        body = _build_run_backtest_body(
            strategy_id,
            prompt=prompt,
            ai_provider=ai_provider,
            ai_model=ai_model,
            cost_bps=cost_bps,
            request_replay=request_replay,
        )
        return await self._client.studio.request(
            "POST", "/api/dee/strategies/", body=body, timeout=timeout
        )

    async def replay_status(
        self,
        strategy_id: str,
        version: str,
        *,
        timeout: float | None = None,
    ) -> Any:
        """Submit (if not yet queued) and read status for a version's replay (`strategy_replay_status`)."""
        return await self._client.studio.request(
            "POST",
            "/api/dee/strategies/",
            body={
                "action": "strategy_replay_status",
                "strategyId": strategy_id,
                "version": version,
            },
            timeout=timeout,
        )

    async def wait_for_replay(
        self,
        strategy_id: str,
        version: str,
        *,
        timeout: float = 120.0,
        poll: float = 1.5,
        request_timeout: float | None = None,
    ) -> Any:
        """Submit (if needed) and poll `strategy_replay_status` until no longer `queued`."""
        step = max(0.25, float(poll))
        deadline = time.monotonic() + max(0.0, float(timeout))
        settle_by = min(deadline, time.monotonic() + _REPLAY_SETTLE_SECONDS)

        async def read() -> Any:
            # A replay queued a moment ago can read as missing (HTTP 404) while Studio's cache catches up.
            while True:
                try:
                    return await self.replay_status(strategy_id, version, timeout=request_timeout)
                except Exception as error:
                    if getattr(error, "status", None) != 404 or time.monotonic() + step > settle_by:
                        raise
                    await asyncio.sleep(step)

        current = await read()
        while (
            isinstance(current, Mapping)
            and current.get("status") == "queued"
            and time.monotonic() + step <= deadline
        ):
            await asyncio.sleep(step)
            current = await read()
        return current

    async def compare_versions(
        self,
        strategy_id: str,
        *,
        left_version: str | None = None,
        right_version: str | None = None,
        timeout: float | None = None,
    ) -> Any:
        """Compare two versions of a strategy (`compare_versions`; defaults to first vs latest)."""
        body: dict[str, Any] = {"action": "compare_versions", "strategyId": strategy_id}
        if left_version is not None:
            body["leftVersion"] = left_version
        if right_version is not None:
            body["rightVersion"] = right_version
        return await self._client.studio.request(
            "POST", "/api/dee/strategies/", body=body, timeout=timeout
        )

    async def report_html(self, report_id: str, *, timeout: float | None = None) -> str:
        """Fetch the standalone sandboxed HTML report (`GET /api/dee/strategies/report/?id=...`)."""
        checked = _validate_report_id(report_id)
        return str(
            await self._client.studio.request(
                "GET",
                "/api/dee/strategies/report/",
                query={"id": checked},
                accept="text/html",
                timeout=timeout,
            )
        )

    async def save_tested(
        self,
        job_id: str,
        *,
        strategy_id: str | None = None,
        name: str | None = None,
        timeout: float | None = None,
    ) -> Any:
        """Save a completed backtest job under the signed-in wallet (`POST /api/dee/tested/`, `save`)."""
        body: dict[str, Any] = {"action": "save", "jobId": job_id}
        if strategy_id is not None:
            body["strategyId"] = strategy_id
        if name is not None:
            body["name"] = name
        return await self._client.studio.request(
            "POST", "/api/dee/tested/", body=body, timeout=timeout
        )

    async def list_tested(self, *, after: int | None = None, timeout: float | None = None) -> Any:
        """List up to 24 saved tested strategies starting at `after` (`POST /api/dee/tested/`, `list`)."""
        checked_after = _validate_after(after)
        body: dict[str, Any] = {"action": "list"}
        if checked_after is not None:
            body["after"] = checked_after
        return await self._client.studio.request(
            "POST", "/api/dee/tested/", body=body, timeout=timeout
        )

    async def read_tested(self, strategy_id: str, *, timeout: float | None = None) -> Any:
        """Read one saved tested strategy and up to 200 history steps (`POST /api/dee/tested/`, `read`)."""
        return await self._client.studio.request(
            "POST",
            "/api/dee/tested/",
            body={"action": "read", "strategyId": strategy_id},
            timeout=timeout,
        )

    async def delete_tested(self, strategy_id: str, *, timeout: float | None = None) -> Any:
        """Delete a saved tested strategy (`POST /api/dee/tested/`, `delete`, idempotent)."""
        return await self._client.studio.request(
            "POST",
            "/api/dee/tested/",
            body={"action": "delete", "strategyId": strategy_id},
            timeout=timeout,
        )
