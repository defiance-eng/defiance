"""High-level sync and async helpers for Defiance Core's Dee autotrade agent and chat."""
from __future__ import annotations

import asyncio
from collections.abc import Mapping, Sequence
import math
import re
import threading
import time
from typing import TYPE_CHECKING, Any, Literal, TypedDict
import uuid

if TYPE_CHECKING:
    from .client import AsyncDefianceClient, DefianceClient

DEE_MARKETS_TTL_SECONDS = 60.0
MAX_DEE_MARKETS = 40
_MARKET_PAGES_CAP = 5
_MARKET_PAGE_LIMIT = 48
_INDEX_BATCH_SIZE = 16
_UINT18_RE = re.compile(r"^\d{1,18}$")
_UNSET: Any = object()


class _DeeMarketRequired(TypedDict):
    kind: Literal["mindshare", "compute", "views"]
    product: str
    marketId: str
    name: str


class DeeMarket(_DeeMarketRequired, total=False):
    """A market Dee can be asked to trade, in the shape Dee's chat and Core's plan checks use."""

    maxLeverage: int | float


DEE_VIEWS_MARKET: DeeMarket = {
    "kind": "views",
    "product": "solo",
    "marketId": "new",
    "name": "New posts",
}

_CORE_MARKET_FIELDS = ("kind", "product", "marketId", "name")


def core_plan(plan: Mapping[str, Any]) -> dict[str, Any]:
    """Return a copy of `plan` with `market` reduced to the four fields Core accepts.

    Dee's chat attaches `maxLeverage` to forward markets; Core rejects unknown fields on
    `DeeMarket` with HTTP 422 (`additionalProperties: false`). The caller's dict is never mutated.
    """
    out = dict(plan)
    market = out.get("market")
    if isinstance(market, Mapping):
        out["market"] = {key: market[key] for key in _CORE_MARKET_FIELDS if key in market}
    return out


def _prepare_command_body(command: Mapping[str, Any]) -> dict[str, Any]:
    payload = dict(command)
    cmd_id = payload.get("id")
    if not isinstance(cmd_id, str) or not cmd_id:
        payload["id"] = str(uuid.uuid4())
    plan = payload.get("plan")
    if isinstance(plan, Mapping):
        payload["plan"] = core_plan(plan)
    note = payload.get("note")
    if payload.get("kind") == "remember" and isinstance(note, Mapping):
        note_copy = dict(note)
        if note_copy.get("source") is None:
            note_copy["source"] = "person"
        payload["note"] = note_copy
    return payload


def _finite_number(value: Any) -> float:
    if isinstance(value, bool) or value is None:
        return 0.0
    if isinstance(value, (int, float)):
        num = float(value)
        return num if math.isfinite(num) else 0.0
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return 0.0
        try:
            num = float(text)
        except ValueError:
            return 0.0
        return num if math.isfinite(num) else 0.0
    return 0.0


def _extract_mindshare_markets(board: Any) -> list[DeeMarket]:
    if not isinstance(board, Mapping):
        return []
    raw_markets = board.get("markets")
    if not isinstance(raw_markets, list):
        return []
    buyable = [
        item
        for item in raw_markets
        if isinstance(item, Mapping)
        and item.get("kind") == "attention-linear-daily-v1"
        and item.get("buyable") is True
    ]
    buyable.sort(key=lambda m: _finite_number(m.get("share")), reverse=True)
    out: list[DeeMarket] = []
    for market in buyable:
        market_id = market.get("id")
        if not isinstance(market_id, str):
            continue
        topics = market.get("topics")
        first_topic = topics[0] if isinstance(topics, list) and topics and isinstance(topics[0], Mapping) else None
        candidates = (
            market.get("displayName"),
            first_topic.get("name") if first_topic is not None else None,
            market.get("a"),
        )
        name = next((c for c in candidates if isinstance(c, str) and c != ""), None)
        if name is None:
            continue
        out.append(
            {
                "kind": "mindshare",
                "product": "attention",
                "marketId": market_id,
                "name": name,
            }
        )
    return out


def _extract_compute_markets(quotes_batches: Sequence[Any]) -> list[DeeMarket]:
    out: list[DeeMarket] = []
    for quotes in quotes_batches:
        if not isinstance(quotes, Mapping):
            continue
        items = quotes.get("items")
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, Mapping):
                continue
            if item.get("tradingEnabled") is not True or item.get("status") != "ready":
                continue
            product = item.get("product")
            market_id = item.get("id")
            name = item.get("name")
            if not (isinstance(product, str) and isinstance(market_id, str) and isinstance(name, str)):
                continue
            entry: DeeMarket = {
                "kind": "compute",
                "product": product,
                "marketId": market_id,
                "name": name,
            }
            max_lev = item.get("maxLeverage")
            if isinstance(max_lev, (int, float)) and not isinstance(max_lev, bool) and math.isfinite(max_lev):
                entry["maxLeverage"] = max_lev
            out.append(entry)
    return out


def _order_dee_markets(mindshare: list[DeeMarket], compute: list[DeeMarket]) -> list[DeeMarket]:
    # Site order: two largest attention markets, new posts, first forward market, then the rest.
    ordered: list[DeeMarket] = [
        *mindshare[:2],
        dict(DEE_VIEWS_MARKET),  # type: ignore[list-item]
        *compute[:1],
        *mindshare[2:],
        *compute[1:],
    ]
    return ordered[:MAX_DEE_MARKETS]


def _copy_markets(markets: Sequence[DeeMarket]) -> list[DeeMarket]:
    return [dict(item) for item in markets]  # type: ignore[misc]


def _build_chat_body(
    text: str,
    *,
    markets: Sequence[Mapping[str, Any]],
    state: Any,
    history: Sequence[Mapping[str, str]] | None = None,
    trades: Sequence[Mapping[str, Any]] | None = None,
    available: str | None = None,
    plan_costs: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    body: dict[str, Any] = {
        "text": text,
        "markets": [dict(m) for m in markets],
        "state": state if state is not None else None,
    }
    if history:
        body["history"] = [dict(turn) for turn in history]
    if trades is not None:
        body["trades"] = [dict(trade) for trade in trades]
    if available is not None:
        body["available"] = available
    elif isinstance(state, Mapping):
        cash = state.get("cash")
        if isinstance(cash, str) and _UINT18_RE.match(cash):
            body["available"] = cash
    if plan_costs is not None:
        body["planCosts"] = dict(plan_costs)
    return body


def load_dee_markets(
    client: DefianceClient,
    *,
    timeout: float | None = None,
) -> list[DeeMarket]:
    """Build the ordered list of markets Dee may trade, matching defiance.so's Dee chat."""
    board = client.core.request("GET", "/v1/games/mindshare/attention", timeout=timeout)
    products: list[str] = []
    seen_products: set[str] = set()
    cursor: str | None = None
    for _ in range(_MARKET_PAGES_CAP):
        query: dict[str, Any] = {
            "category": "ai",
            "type": "directional",
            "limit": _MARKET_PAGE_LIMIT,
        }
        if cursor is not None:
            query["cursor"] = cursor
        page = client.core.request("GET", "/v1/markets", query=query, timeout=timeout)
        items = page.get("items") if isinstance(page, Mapping) else None
        if isinstance(items, list):
            for item in items:
                product = item.get("product") if isinstance(item, Mapping) else None
                if isinstance(product, str) and product not in seen_products:
                    seen_products.add(product)
                    products.append(product)
        next_cursor = page.get("nextCursor") if isinstance(page, Mapping) else None
        if not isinstance(next_cursor, str) or not next_cursor:
            break
        cursor = next_cursor

    batches: list[Any] = []
    for offset in range(0, len(products), _INDEX_BATCH_SIZE):
        batch = products[offset : offset + _INDEX_BATCH_SIZE]
        batches.append(
            client.core.request(
                "GET",
                "/v1/indices",
                query={"products": ",".join(batch)},
                timeout=timeout,
            )
        )

    return _order_dee_markets(
        _extract_mindshare_markets(board),
        _extract_compute_markets(batches),
    )


async def async_load_dee_markets(
    client: AsyncDefianceClient,
    *,
    timeout: float | None = None,
) -> list[DeeMarket]:
    """Asynchronously build the ordered list of markets Dee may trade, matching defiance.so."""

    async def _list_products() -> list[str]:
        products: list[str] = []
        seen_products: set[str] = set()
        cursor: str | None = None
        for _ in range(_MARKET_PAGES_CAP):
            query: dict[str, Any] = {
                "category": "ai",
                "type": "directional",
                "limit": _MARKET_PAGE_LIMIT,
            }
            if cursor is not None:
                query["cursor"] = cursor
            page = await client.core.request("GET", "/v1/markets", query=query, timeout=timeout)
            items = page.get("items") if isinstance(page, Mapping) else None
            if isinstance(items, list):
                for item in items:
                    product = item.get("product") if isinstance(item, Mapping) else None
                    if isinstance(product, str) and product not in seen_products:
                        seen_products.add(product)
                        products.append(product)
            next_cursor = page.get("nextCursor") if isinstance(page, Mapping) else None
            if not isinstance(next_cursor, str) or not next_cursor:
                break
            cursor = next_cursor
        return products

    board, products = await asyncio.gather(
        client.core.request("GET", "/v1/games/mindshare/attention", timeout=timeout),
        _list_products(),
    )

    batches: list[Any] = []
    for offset in range(0, len(products), _INDEX_BATCH_SIZE):
        batch = products[offset : offset + _INDEX_BATCH_SIZE]
        batches.append(
            await client.core.request(
                "GET",
                "/v1/indices",
                query={"products": ",".join(batch)},
                timeout=timeout,
            )
        )

    return _order_dee_markets(
        _extract_mindshare_markets(board),
        _extract_compute_markets(batches),
    )


class DeeClient:
    """Synchronous helpers for Dee (Core state/runs/replay and Studio chat with context)."""

    def __init__(self, client: DefianceClient) -> None:
        self._client = client
        self._cache_lock = threading.Lock()
        self._cached_at: float | None = None
        self._cached_markets: list[DeeMarket] | None = None

    def state(self, *, timeout: float | None = None) -> Any:
        """Read the account's Dee state, permit, limits, and active run (`GET /v1/dee`)."""
        return self._client.core.request("GET", "/v1/dee", timeout=timeout)

    def runs(self, *, timeout: float | None = None) -> Any:
        """List the account's finished Dee runs (`GET /v1/dee/runs`)."""
        return self._client.core.request("GET", "/v1/dee/runs", timeout=timeout)

    def run_trades(self, run_id: str, *, timeout: float | None = None) -> Any:
        """List trades for a Dee run (`GET /v1/dee/runs/{id}/trades`)."""
        return self._client.core.request(
            "GET",
            "/v1/dee/runs/{id}/trades",
            path_params={"id": run_id},
            timeout=timeout,
        )

    def run_events(
        self,
        run_id: str,
        *,
        after: int | None = None,
        timeout: float | None = None,
    ) -> Any:
        """List events for a Dee run (`GET /v1/dee/runs/{id}/events`), optionally after `seq`."""
        query = {"after": after} if after is not None else None
        return self._client.core.request(
            "GET",
            "/v1/dee/runs/{id}/events",
            path_params={"id": run_id},
            query=query,
            timeout=timeout,
        )

    def markets(
        self,
        *,
        refresh: bool = False,
        timeout: float | None = None,
    ) -> list[DeeMarket]:
        """Return the ordered markets Dee can trade (cached per client for 60s unless `refresh=True`)."""
        now = time.monotonic()
        if not refresh:
            with self._cache_lock:
                if (
                    self._cached_markets is not None
                    and self._cached_at is not None
                    and now - self._cached_at < DEE_MARKETS_TTL_SECONDS
                ):
                    return _copy_markets(self._cached_markets)
        loaded = load_dee_markets(self._client, timeout=timeout)
        with self._cache_lock:
            self._cached_at = time.monotonic()
            self._cached_markets = _copy_markets(loaded)
        return _copy_markets(loaded)

    def chat(
        self,
        text: str,
        *,
        history: Sequence[Mapping[str, str]] | None = None,
        state: Any = _UNSET,
        markets: Sequence[Mapping[str, Any]] | None = None,
        trades: Sequence[Mapping[str, Any]] | None = None,
        available: str | None = None,
        plan_costs: Mapping[str, Any] | None = None,
        timeout: float | None = None,
    ) -> Any:
        """Send a message to Dee (`POST /api/dee/chat/`), loading state first and then markets when omitted."""
        # Fetch state first so a refused session fails before reading the market catalogue.
        resolved_state = self.state(timeout=timeout) if state is _UNSET else state
        resolved_markets = self.markets(timeout=timeout) if markets is None else markets
        body = _build_chat_body(
            text,
            markets=resolved_markets,
            state=resolved_state,
            history=history,
            trades=trades,
            available=available,
            plan_costs=plan_costs,
        )
        return self._client.studio.request("POST", "/api/dee/chat/", body=body, timeout=timeout)

    def replay(self, plan: Mapping[str, Any], *, timeout: float | None = None) -> Any:
        """Replay a Dee plan over the last day of recorded prices (`POST /v1/dee/replay`).

        Accepts a plan as Dee's chat proposed it and strips `market` via `core_plan`.
        """
        return self._client.core.request(
            "POST",
            "/v1/dee/replay",
            body={"plan": core_plan(plan)},
            timeout=timeout,
        )

    def command(self, command: Mapping[str, Any], *, timeout: float | None = None) -> Any:
        """Send a Dee command (`POST /v1/dee/commands`).

        Generates a UUIDv4 `id` when omitted, strips `plan.market` via `core_plan`, and defaults
        `note.source` to `"person"` on `remember` commands without mutating the caller's dict.
        """
        return self._client.core.request(
            "POST",
            "/v1/dee/commands",
            body=_prepare_command_body(command),
            timeout=timeout,
        )


class AsyncDeeClient:
    """Asynchronous helpers for Dee (Core state/runs/replay and Studio chat with context)."""

    def __init__(self, client: AsyncDefianceClient) -> None:
        self._client = client
        self._cached_at: float | None = None
        self._cached_markets: list[DeeMarket] | None = None

    async def state(self, *, timeout: float | None = None) -> Any:
        """Read the account's Dee state, permit, limits, and active run (`GET /v1/dee`)."""
        return await self._client.core.request("GET", "/v1/dee", timeout=timeout)

    async def runs(self, *, timeout: float | None = None) -> Any:
        """List the account's finished Dee runs (`GET /v1/dee/runs`)."""
        return await self._client.core.request("GET", "/v1/dee/runs", timeout=timeout)

    async def run_trades(self, run_id: str, *, timeout: float | None = None) -> Any:
        """List trades for a Dee run (`GET /v1/dee/runs/{id}/trades`)."""
        return await self._client.core.request(
            "GET",
            "/v1/dee/runs/{id}/trades",
            path_params={"id": run_id},
            timeout=timeout,
        )

    async def run_events(
        self,
        run_id: str,
        *,
        after: int | None = None,
        timeout: float | None = None,
    ) -> Any:
        """List events for a Dee run (`GET /v1/dee/runs/{id}/events`), optionally after `seq`."""
        query = {"after": after} if after is not None else None
        return await self._client.core.request(
            "GET",
            "/v1/dee/runs/{id}/events",
            path_params={"id": run_id},
            query=query,
            timeout=timeout,
        )

    async def markets(
        self,
        *,
        refresh: bool = False,
        timeout: float | None = None,
    ) -> list[DeeMarket]:
        """Return the ordered markets Dee can trade (cached per client for 60s unless `refresh=True`)."""
        now = time.monotonic()
        if (
            not refresh
            and self._cached_markets is not None
            and self._cached_at is not None
            and now - self._cached_at < DEE_MARKETS_TTL_SECONDS
        ):
            return _copy_markets(self._cached_markets)
        loaded = await async_load_dee_markets(self._client, timeout=timeout)
        self._cached_at = time.monotonic()
        self._cached_markets = _copy_markets(loaded)
        return _copy_markets(loaded)

    async def chat(
        self,
        text: str,
        *,
        history: Sequence[Mapping[str, str]] | None = None,
        state: Any = _UNSET,
        markets: Sequence[Mapping[str, Any]] | None = None,
        trades: Sequence[Mapping[str, Any]] | None = None,
        available: str | None = None,
        plan_costs: Mapping[str, Any] | None = None,
        timeout: float | None = None,
    ) -> Any:
        """Send a message to Dee (`POST /api/dee/chat/`), loading state first and then markets when omitted."""
        # Fetch state first so a refused session fails before reading the market catalogue.
        resolved_state = await self.state(timeout=timeout) if state is _UNSET else state
        resolved_markets = await self.markets(timeout=timeout) if markets is None else markets
        body = _build_chat_body(
            text,
            markets=resolved_markets,
            state=resolved_state,
            history=history,
            trades=trades,
            available=available,
            plan_costs=plan_costs,
        )
        return await self._client.studio.request(
            "POST", "/api/dee/chat/", body=body, timeout=timeout
        )

    async def replay(self, plan: Mapping[str, Any], *, timeout: float | None = None) -> Any:
        """Replay a Dee plan over the last day of recorded prices (`POST /v1/dee/replay`).

        Accepts a plan as Dee's chat proposed it and strips `market` via `core_plan`.
        """
        return await self._client.core.request(
            "POST",
            "/v1/dee/replay",
            body={"plan": core_plan(plan)},
            timeout=timeout,
        )

    async def command(self, command: Mapping[str, Any], *, timeout: float | None = None) -> Any:
        """Send a Dee command (`POST /v1/dee/commands`).

        Generates a UUIDv4 `id` when omitted, strips `plan.market` via `core_plan`, and defaults
        `note.source` to `"person"` on `remember` commands without mutating the caller's dict.
        """
        return await self._client.core.request(
            "POST",
            "/v1/dee/commands",
            body=_prepare_command_body(command),
            timeout=timeout,
        )
