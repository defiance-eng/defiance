"""Sync and async HTTP/SSE clients for Defiance Core and Defiance AI Studio."""
from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator, Mapping, Sequence
from contextlib import asynccontextmanager, contextmanager
from dataclasses import dataclass
from datetime import timezone
from email.utils import parsedate_to_datetime
import inspect
import json
import math
import re
import threading
import time
from typing import Any, Literal
from urllib.parse import quote, urlencode, urlsplit
import uuid

import httpx

from .dee import AsyncDeeClient, DeeClient
from .errors import DefianceApiError
from .mcp import MCP_URL, AsyncMcpClient, McpClient
from .routes import ROUTES
from .strategies import AsyncStrategiesClient, StrategiesClient
from .streams import SseEvent, StudioChatChunk, aiter_sse_bytes, iter_sse_bytes

CORE_URL = "https://api.defiance.so"
STUDIO_URL = "https://defiance.so"

Surface = Literal["core", "studio"]
TokenSource = str | Callable[[], str | None]
AsyncTokenSource = str | Callable[[], str | None | Awaitable[str | None]]

_LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})
_PATH_PARAM_RE = re.compile(r"\{([^}]+)\}")
_DOMAIN_ATTR_RE = re.compile(r";\s*domain\s*=", re.IGNORECASE)
_STUDIO_GUEST_COOKIE_LANES: dict[str, str] = {
    "/api/dee/backtest/": "dee_replay_guest",
    "/api/dee/studio-chat/": "dee_quant_guest",
    "/api/dee/optimize/": "dee_optimize_guest",
    "/api/dee/custom-models/generate/": "dee_model_guest",
}


def _validate_request_body(surface: Surface, method: str, path: str, body: Any) -> None:
    if (
        surface == "studio"
        and method.upper() == "POST"
        and path == "/api/dee/strategies/"
        and isinstance(body, Mapping)
        and body.get("action") == "close_position"
        and "closeFraction" in body
    ):
        frac = body["closeFraction"]
        if (
            isinstance(frac, bool)
            or not isinstance(frac, (int, float))
            or not math.isfinite(frac)
            or frac < 0.1
            or frac > 1.0
        ):
            raise ValueError(
                "closeFraction must be a finite number between 0.1 and 1 (omit for a full close)"
            )


@dataclass(frozen=True, slots=True)
class WalletChallenge:
    message: str
    nonce: str
    expires: int


@dataclass(frozen=True, slots=True)
class WalletSession:
    token: str
    address: str
    expires: int


@dataclass(slots=True)
class _StoredCookie:
    value: str
    secure: bool
    expires_at: float | None


def _service_origin(value: str) -> str:
    parsed = urlsplit(value)
    hostname = parsed.hostname or ""
    local = hostname in _LOCAL_HOSTS
    if (
        (parsed.scheme != "https" and not (parsed.scheme == "http" and local))
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path not in ("", "/")
        or parsed.query != ""
        or parsed.fragment != ""
        or not parsed.netloc
    ):
        raise ValueError("Expected an HTTPS origin, or a loopback HTTP origin")
    return f"{parsed.scheme}://{parsed.netloc}"


def _request_url(
    base: str,
    path: str,
    *,
    path_params: Mapping[str, str | int] | None = None,
    query: Mapping[str, Any] | None = None,
) -> str:
    def _replace(match: re.Match[str]) -> str:
        key = match.group(1)
        if not path_params or key not in path_params:
            raise ValueError(f"Invalid path parameter: {key}")
        raw = path_params[key]
        if raw is None or isinstance(raw, bool):
            raise ValueError(f"Invalid path parameter: {key}")
        rendered_val = str(raw)
        if rendered_val in ("", ".", ".."):
            raise ValueError(f"Invalid path parameter: {key}")
        return quote(rendered_val, safe="")

    rendered_path = _PATH_PARAM_RE.sub(_replace, path)
    url = base + rendered_path
    if query:
        pairs: list[tuple[str, str]] = []
        for k, raw in query.items():
            if raw is None:
                continue
            if isinstance(raw, (list, tuple)):
                for item in raw:
                    if item is not None:
                        pairs.append((k, _query_scalar(item)))
            else:
                pairs.append((k, _query_scalar(raw)))
        if pairs:
            url = f"{url}?{urlencode(pairs)}"
    return url


def _query_scalar(value: Any) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value)


def _default_cookie_path(request_path: str) -> str:
    if not request_path or not request_path.startswith("/") or request_path.count("/") == 1:
        return "/"
    return request_path.rsplit("/", 1)[0] or "/"


def _cookie_path_matches(request_path: str, cookie_path: str) -> bool:
    if request_path == cookie_path:
        return True
    if cookie_path.endswith("/"):
        return request_path.startswith(cookie_path)
    return request_path.startswith(cookie_path + "/")


class _HostOnlyCookieStore:
    """In-memory per-client host-only, path-scoped cookie store (drops Domain= cookies)."""

    def __init__(self) -> None:
        self._cookies: dict[tuple[str, str, str], _StoredCookie] = {}
        self._lock = threading.Lock()

    def ingest(self, url: str, set_cookie_headers: Sequence[str]) -> None:
        parsed = urlsplit(url)
        host = (parsed.hostname or "").lower()
        req_path = parsed.path or "/"
        now = time.time()

        with self._lock:
            for header in set_cookie_headers:
                # Drop Domain-scoped cookies to isolate separate services & caller-configured origins.
                if _DOMAIN_ATTR_RE.search(header):
                    continue
                parts = [p.strip() for p in header.split(";")]
                if not parts or "=" not in parts[0]:
                    continue
                name, value = parts[0].split("=", 1)
                name = name.strip()
                if not name:
                    continue
                cookie_path = _default_cookie_path(req_path)
                secure = False
                expires_at: float | None = None
                delete = False
                for attr in parts[1:]:
                    if not attr:
                        continue
                    if "=" in attr:
                        ak, av = attr.split("=", 1)
                        ak_l = ak.strip().lower()
                        av = av.strip()
                        if ak_l == "path" and av.startswith("/"):
                            cookie_path = av
                        elif ak_l == "max-age":
                            try:
                                max_age = int(av)
                            except ValueError:
                                continue
                            if max_age <= 0:
                                delete = True
                            else:
                                expires_at = now + max_age
                        elif ak_l == "expires" and expires_at is None:
                            try:
                                dt = parsedate_to_datetime(av)
                                if dt.tzinfo is None:
                                    dt = dt.replace(tzinfo=timezone.utc)
                                ts = dt.timestamp()
                                if ts <= now:
                                    delete = True
                                else:
                                    expires_at = ts
                            except (TypeError, ValueError):
                                continue
                    else:
                        if attr.lower() == "secure":
                            secure = True

                key = (host, cookie_path, name)
                if delete:
                    self._cookies.pop(key, None)
                else:
                    self._cookies[key] = _StoredCookie(
                        value=value.strip(), secure=secure, expires_at=expires_at
                    )

    def header_for(self, url: str) -> str | None:
        parsed = urlsplit(url)
        host = (parsed.hostname or "").lower()
        req_path = parsed.path or "/"
        is_https = parsed.scheme == "https"
        now = time.time()

        matched: list[tuple[int, str, str]] = []
        expired: list[tuple[str, str, str]] = []
        with self._lock:
            for (c_host, c_path, c_name), cookie in self._cookies.items():
                if cookie.expires_at is not None and cookie.expires_at <= now:
                    expired.append((c_host, c_path, c_name))
                    continue
                if c_host != host:
                    continue
                if cookie.secure and not is_https:
                    continue
                if _cookie_path_matches(req_path, c_path):
                    matched.append((len(c_path), c_name, cookie.value))

            for key in expired:
                self._cookies.pop(key, None)
        if not matched:
            return None
        matched.sort(key=lambda item: -item[0])
        return "; ".join(f"{name}={val}" for _, name, val in matched)

    def has_cookie(self, url: str, name: str) -> bool:
        parsed = urlsplit(url)
        host = (parsed.hostname or "").lower()
        req_path = parsed.path or "/"
        is_https = parsed.scheme == "https"
        now = time.time()

        expired: list[tuple[str, str, str]] = []
        found = False
        with self._lock:
            for (c_host, c_path, c_name), cookie in self._cookies.items():
                if cookie.expires_at is not None and cookie.expires_at <= now:
                    expired.append((c_host, c_path, c_name))
                    continue
                if c_name != name or c_host != host:
                    continue
                if cookie.secure and not is_https:
                    continue
                if _cookie_path_matches(req_path, c_path):
                    found = True
                    break
            for key in expired:
                self._cookies.pop(key, None)
        return found


def _lookup_operation(surface: Surface, method: str, path: str) -> dict[str, Any]:
    upper_method = method.upper()
    op = ROUTES[surface].get(f"{upper_method} {path}")
    if op is None:
        raise ValueError(f"Unknown Defiance operation: {upper_method} {path}")
    return op


def _parse_error_body(raw_bytes: bytes) -> Any:
    if not raw_bytes:
        return None
    text = raw_bytes.decode("utf-8", errors="replace")
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return text


def _raise_for_status(response: httpx.Response, *, raw_body: bytes | None = None) -> None:
    if 200 <= response.status_code < 300:
        return
    body_bytes = raw_body if raw_body is not None else response.content
    detail = _parse_error_body(body_bytes)
    retry_after = response.headers.get("retry-after")
    if 300 <= response.status_code < 400:
        raise DefianceApiError(
            response.status_code,
            detail,
            retry_after,
            message=f"Defiance request received unexpected redirect (HTTP {response.status_code}); redirects are disabled",
        )
    raise DefianceApiError(response.status_code, detail, retry_after)


def _decode_response(method: str, response: httpx.Response) -> Any:
    if response.status_code in (204, 205) or method.upper() == "HEAD" or not response.content:
        return None
    content_type = (response.headers.get("content-type") or "").split(";")[0].strip().lower()
    if content_type == "application/json" or content_type.endswith("+json"):
        return response.json()
    if content_type.startswith("text/"):
        return response.text
    return response.content


def _read_challenge(value: Any) -> WalletChallenge:
    if (
        not isinstance(value, Mapping)
        or not isinstance(value.get("message"), str)
        or not isinstance(value.get("nonce"), str)
        or not isinstance(value.get("expires"), int)
        or isinstance(value.get("expires"), bool)
    ):
        raise ValueError("Invalid wallet challenge response")
    return WalletChallenge(
        message=value["message"],
        nonce=value["nonce"],
        expires=value["expires"],
    )


def _read_session(value: Any) -> WalletSession:
    if (
        not isinstance(value, Mapping)
        or not isinstance(value.get("token"), str)
        or not isinstance(value.get("address"), str)
        or not isinstance(value.get("expires"), int)
        or isinstance(value.get("expires"), bool)
    ):
        raise ValueError("Invalid wallet session response")
    return WalletSession(
        token=value["token"],
        address=value["address"],
        expires=value["expires"],
    )


class _BaseTransportConfig:
    def __init__(
        self,
        *,
        core_url: str = CORE_URL,
        studio_url: str = STUDIO_URL,
        mcp_url: str = MCP_URL,
        origin: str | None = None,
        wallet_session: Any = None,
        privy_access_token: Any = None,
        privy_identity: Any = None,
    ) -> None:
        self.bases: dict[Surface, str] = {
            "core": _service_origin(core_url),
            "studio": _service_origin(studio_url),
        }
        self.origin = _service_origin(origin) if origin is not None else self.bases["studio"]
        self.credentials: dict[str, Any] = {
            "walletSession": wallet_session,
            "privyAccessToken": privy_access_token,
            "privyIdentity": privy_identity,
        }
        self.cookies = _HostOnlyCookieStore()

    def build_headers(
        self,
        url: str,
        *,
        operation: Mapping[str, Any],
        token: str | None,
        accept: str | None,
        has_body: bool,
    ) -> dict[str, str]:
        headers: dict[str, str] = {"Accept": accept or "application/json"}
        if has_body:
            headers["Content-Type"] = "application/json"
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if operation["origin"] or token:
            headers["Origin"] = self.origin
        cookie_header = self.cookies.header_for(url)
        if cookie_header:
            headers["Cookie"] = cookie_header
        return headers


class EndpointClient:
    """Synchronous typed endpoint client bound to a single Defiance API surface."""

    def __init__(self, client: DefianceClient, surface: Surface) -> None:
        self._client = client
        self._surface = surface

    def request_raw(
        self,
        method: str,
        path: str,
        *,
        path_params: Mapping[str, str | int] | None = None,
        query: Mapping[str, Any] | None = None,
        body: Any = None,
        accept: str | None = None,
        timeout: float | httpx.Timeout | None = None,
    ) -> httpx.Response:
        return self._client._send(
            self._surface,
            method,
            path,
            path_params=path_params,
            query=query,
            body=body,
            accept=accept,
            timeout=timeout,
        )

    def request(
        self,
        method: str,
        path: str,
        *,
        path_params: Mapping[str, str | int] | None = None,
        query: Mapping[str, Any] | None = None,
        body: Any = None,
        accept: str | None = None,
        timeout: float | httpx.Timeout | None = None,
    ) -> Any:
        response = self.request_raw(
            method,
            path,
            path_params=path_params,
            query=query,
            body=body,
            accept=accept,
            timeout=timeout,
        )
        return _decode_response(method, response)

    @contextmanager
    def stream_raw(
        self,
        method: str,
        path: str,
        *,
        path_params: Mapping[str, str | int] | None = None,
        query: Mapping[str, Any] | None = None,
        body: Any = None,
        accept: str = "text/event-stream",
        timeout: float | httpx.Timeout | None = None,
    ) -> Iterator[httpx.Response]:
        with self._client._stream(
            self._surface,
            method,
            path,
            path_params=path_params,
            query=query,
            body=body,
            accept=accept,
            timeout=timeout,
        ) as response:
            yield response


class StudioClient(EndpointClient):
    """Synchronous AI Studio helper methods on top of the generated Studio route surface."""

    def flow_markets(
        self,
        *,
        kind: Literal["attention", "views"] | None = None,
        cursor: str | None = None,
    ) -> Any:
        query: dict[str, Any] = {}
        if kind is not None:
            query["kind"] = kind
        if cursor is not None:
            query["cursor"] = cursor
        return self.request("GET", "/api/dee/flow-markets/", query=query or None)

    def backtest(self, body: Mapping[str, Any], *, timeout: float | None = None) -> Any:
        return self.request("POST", "/api/dee/backtest/", body=dict(body), timeout=timeout)

    def get_backtest(self, backtest_id: str, *, timeout: float | None = None) -> Any:
        return self.backtest({"id": backtest_id}, timeout=timeout)

    def run_backtest(
        self,
        body: Mapping[str, Any],
        *,
        timeout: float = 120.0,
        poll: float = 1.5,
        request_timeout: float | None = None,
    ) -> Any:
        """Start a backtest and poll until no longer queued (or `timeout` seconds elapse).

        A missing `id` gets a new UUIDv4. Returns the last job read, even if still `queued`.
        """
        raw_id = body.get("id")
        job_id = raw_id if isinstance(raw_id, str) and raw_id else str(uuid.uuid4())
        payload = {**dict(body), "id": job_id}
        step = max(0.25, float(poll))
        deadline = time.monotonic() + max(0.0, float(timeout))
        job = self.backtest(payload, timeout=request_timeout)
        while (
            isinstance(job, Mapping)
            and job.get("status") == "queued"
            and time.monotonic() + step <= deadline
        ):
            time.sleep(step)
            job = self.get_backtest(job_id, timeout=request_timeout)
        return job

    def get_research(self, job_id: str, *, timeout: float | None = None) -> Any:
        return self.request(
            "GET", "/api/dee/studio-chat/", query={"jobId": job_id}, timeout=timeout
        )

    def published(self, strategy_id: str | None = None) -> Any:
        query = {"id": strategy_id} if strategy_id is not None else None
        return self.request("GET", "/api/dee/publish/", query=query)

    def pm_registry(
        self,
        *,
        category: str | None = None,
        venue: str | None = None,
        limit: int | None = None,
        timeout: float | None = None,
    ) -> Any:
        query: dict[str, Any] = {}
        if category is not None:
            query["category"] = category
        if venue is not None:
            query["venue"] = venue
        if limit is not None:
            query["limit"] = limit
        return self.request(
            "GET", "/api/dee/pm-registry/", query=query or None, timeout=timeout
        )


class _MarketsHelper:
    def __init__(self, core: EndpointClient) -> None:
        self._core = core

    def list(self, query: Mapping[str, Any] | None = None) -> Any:
        return self._core.request("GET", "/v1/markets", query=query)

    def get(self, market_id: str) -> Any:
        return self._core.request("GET", "/v1/markets/{id}", path_params={"id": market_id})

    def categories(self) -> Any:
        return self._core.request("GET", "/v1/markets/categories")


class _AuthHelper:
    def __init__(self, core: EndpointClient) -> None:
        self._core = core

    def challenge(self, address: str) -> WalletChallenge:
        return _read_challenge(
            self._core.request("POST", "/v1/auth/challenge", body={"address": address})
        )

    def verify(self, address: str, nonce: str, signature: str) -> WalletSession:
        return _read_session(
            self._core.request(
                "POST",
                "/v1/auth/verify",
                body={"address": address, "nonce": nonce, "signature": signature},
            )
        )


class DefianceClient:
    """Synchronous client for Defiance Core (`api.defiance.so`) and AI Studio (`defiance.so`)."""

    def __init__(
        self,
        *,
        core_url: str = CORE_URL,
        studio_url: str = STUDIO_URL,
        mcp_url: str = MCP_URL,
        origin: str | None = None,
        wallet_session: TokenSource | None = None,
        privy_access_token: TokenSource | None = None,
        privy_identity: TokenSource | None = None,
        timeout: float | httpx.Timeout = 30.0,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._cfg = _BaseTransportConfig(
            core_url=core_url,
            studio_url=studio_url,
            origin=origin,
            wallet_session=wallet_session,
            privy_access_token=privy_access_token,
            privy_identity=privy_identity,
        )
        self._http = httpx.Client(
            follow_redirects=False,
            timeout=timeout,
            transport=transport,
        )
        self._guest_lane_locks_guard = threading.Lock()
        self._guest_lane_locks: dict[str, threading.Lock] = {}
        self.core = EndpointClient(self, "core")
        self.studio = StudioClient(self, "studio")
        self.dee = DeeClient(self)
        self.strategies = StrategiesClient(self)
        self.mcp = McpClient(self, mcp_url)
        self.markets = _MarketsHelper(self.core)
        self.auth = _AuthHelper(self.core)

    def _guest_lane_lock(self, path: str) -> threading.Lock:
        with self._guest_lane_locks_guard:
            lock = self._guest_lane_locks.get(path)
            if lock is None:
                lock = threading.Lock()
                self._guest_lane_locks[path] = lock
            return lock

    def close(self) -> None:
        self._http.close()

    def __enter__(self) -> DefianceClient:
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    def _resolve_token(self, credential: str | None) -> str | None:
        if not credential:
            return None
        source = self._cfg.credentials.get(credential)
        if callable(source):
            return source()
        return source

    def _build_request(
        self,
        method: str,
        url: str,
        *,
        op: Mapping[str, Any],
        token: str | None,
        content: bytes | None,
        accept: str | None,
        timeout: float | httpx.Timeout | None,
    ) -> httpx.Request:
        headers = self._cfg.build_headers(
            url, operation=op, token=token, accept=accept, has_body=content is not None
        )
        self._http.cookies.clear()
        request = self._http.build_request(method.upper(), url, headers=headers, content=content)
        if timeout is not None:
            request.extensions["timeout"] = (
                timeout.as_dict()
                if isinstance(timeout, httpx.Timeout)
                else httpx.Timeout(timeout).as_dict()
            )
        return request

    def _send(
        self,
        surface: Surface,
        method: str,
        path: str,
        *,
        path_params: Mapping[str, str | int] | None = None,
        query: Mapping[str, Any] | None = None,
        body: Any = None,
        accept: str | None = None,
        timeout: float | httpx.Timeout | None = None,
    ) -> httpx.Response:
        op = _lookup_operation(surface, method, path)
        _validate_request_body(surface, method, path, body)
        url = _request_url(self._cfg.bases[surface], path, path_params=path_params, query=query)
        token = self._resolve_token(op["credential"])
        content = None if body is None else json.dumps(body).encode("utf-8")

        guest_cookie = (
            _STUDIO_GUEST_COOKIE_LANES.get(path) if surface == "studio" and not token else None
        )
        response: httpx.Response | None = None
        if guest_cookie is not None and not self._cfg.cookies.has_cookie(url, guest_cookie):
            with self._guest_lane_lock(path):
                if not self._cfg.cookies.has_cookie(url, guest_cookie):
                    request = self._build_request(
                        method,
                        url,
                        op=op,
                        token=token,
                        content=content,
                        accept=accept,
                        timeout=timeout,
                    )
                    response = self._http.send(request)
                    self._http.cookies.clear()
                    self._cfg.cookies.ingest(url, response.headers.get_list("set-cookie"))
        if response is None:
            request = self._build_request(
                method,
                url,
                op=op,
                token=token,
                content=content,
                accept=accept,
                timeout=timeout,
            )
            response = self._http.send(request)
            self._http.cookies.clear()
            self._cfg.cookies.ingest(url, response.headers.get_list("set-cookie"))
        _raise_for_status(response)
        return response

    @contextmanager
    def _stream(
        self,
        surface: Surface,
        method: str,
        path: str,
        *,
        path_params: Mapping[str, str | int] | None = None,
        query: Mapping[str, Any] | None = None,
        body: Any = None,
        accept: str | None = None,
        timeout: float | httpx.Timeout | None = None,
    ) -> Iterator[httpx.Response]:
        op = _lookup_operation(surface, method, path)
        _validate_request_body(surface, method, path, body)
        url = _request_url(self._cfg.bases[surface], path, path_params=path_params, query=query)
        token = self._resolve_token(op["credential"])
        content = None if body is None else json.dumps(body).encode("utf-8")
        stream_timeout = (
            timeout
            if timeout is not None
            else httpx.Timeout(connect=30.0, read=None, write=30.0, pool=30.0)
        )
        guest_cookie = (
            _STUDIO_GUEST_COOKIE_LANES.get(path) if surface == "studio" and not token else None
        )
        response: httpx.Response | None = None
        try:
            if guest_cookie is not None and not self._cfg.cookies.has_cookie(url, guest_cookie):
                with self._guest_lane_lock(path):
                    if not self._cfg.cookies.has_cookie(url, guest_cookie):
                        request = self._build_request(
                            method,
                            url,
                            op=op,
                            token=token,
                            content=content,
                            accept=accept,
                            timeout=stream_timeout,
                        )
                        response = self._http.send(request, stream=True)
                        self._http.cookies.clear()
                        self._cfg.cookies.ingest(url, response.headers.get_list("set-cookie"))
            if response is None:
                request = self._build_request(
                    method,
                    url,
                    op=op,
                    token=token,
                    content=content,
                    accept=accept,
                    timeout=stream_timeout,
                )
                response = self._http.send(request, stream=True)
                self._http.cookies.clear()
                self._cfg.cookies.ingest(url, response.headers.get_list("set-cookie"))
            if not (200 <= response.status_code < 300):
                raw_body = response.read()
                _raise_for_status(response, raw_body=raw_body)
            yield response
        finally:
            if response is not None:
                response.close()

    def stream_account(
        self,
        *,
        vault: bool | str | None = None,
        portfolio: bool | str | None = None,
        timeout: float | httpx.Timeout | None = None,
    ) -> Iterator[SseEvent]:
        """Subscribe to `GET /v1/account/stream` SSE snapshots."""
        query: dict[str, Any] = {}
        if vault is not None:
            query["vault"] = vault
        if portfolio is not None:
            query["portfolio"] = portfolio
        with self.core.stream_raw(
            "GET", "/v1/account/stream", query=query or None, timeout=timeout
        ) as response:
            yield from iter_sse_bytes(response.iter_bytes())

    def stream_dee(self, *, timeout: float | httpx.Timeout | None = None) -> Iterator[SseEvent]:
        """Subscribe to `GET /v1/dee/stream` Core Dee SSE events."""
        with self.core.stream_raw("GET", "/v1/dee/stream", timeout=timeout) as response:
            yield from iter_sse_bytes(response.iter_bytes())

    def stream_studio_chat(
        self,
        body: Mapping[str, Any],
        *,
        timeout: float | httpx.Timeout | None = None,
    ) -> Iterator[StudioChatChunk]:
        """Call `POST /api/dee/studio-chat/`, discriminating immediate SSE vs buffered JSON job responses."""
        with self.studio.stream_raw(
            "POST",
            "/api/dee/studio-chat/",
            body=dict(body),
            accept="text/event-stream, application/json",
            timeout=timeout,
        ) as response:
            media = (response.headers.get("content-type") or "").split(";")[0].strip().lower()
            if media == "text/event-stream":
                for ev in iter_sse_bytes(response.iter_bytes()):
                    yield StudioChatChunk(kind="sse", event=ev)
            else:
                raw = response.read()
                payload = json.loads(raw.decode("utf-8")) if raw else None
                yield StudioChatChunk(kind="json", payload=payload)


class AsyncEndpointClient:
    """Asynchronous typed endpoint client bound to a single Defiance API surface."""

    def __init__(self, client: AsyncDefianceClient, surface: Surface) -> None:
        self._client = client
        self._surface = surface

    async def request_raw(
        self,
        method: str,
        path: str,
        *,
        path_params: Mapping[str, str | int] | None = None,
        query: Mapping[str, Any] | None = None,
        body: Any = None,
        accept: str | None = None,
        timeout: float | httpx.Timeout | None = None,
    ) -> httpx.Response:
        return await self._client._send(
            self._surface,
            method,
            path,
            path_params=path_params,
            query=query,
            body=body,
            accept=accept,
            timeout=timeout,
        )

    async def request(
        self,
        method: str,
        path: str,
        *,
        path_params: Mapping[str, str | int] | None = None,
        query: Mapping[str, Any] | None = None,
        body: Any = None,
        accept: str | None = None,
        timeout: float | httpx.Timeout | None = None,
    ) -> Any:
        response = await self.request_raw(
            method,
            path,
            path_params=path_params,
            query=query,
            body=body,
            accept=accept,
            timeout=timeout,
        )
        return _decode_response(method, response)

    @asynccontextmanager
    async def stream_raw(
        self,
        method: str,
        path: str,
        *,
        path_params: Mapping[str, str | int] | None = None,
        query: Mapping[str, Any] | None = None,
        body: Any = None,
        accept: str = "text/event-stream",
        timeout: float | httpx.Timeout | None = None,
    ) -> AsyncIterator[httpx.Response]:
        async with self._client._stream(
            self._surface,
            method,
            path,
            path_params=path_params,
            query=query,
            body=body,
            accept=accept,
            timeout=timeout,
        ) as response:
            yield response


class AsyncStudioClient(AsyncEndpointClient):
    """Asynchronous AI Studio helper methods."""

    async def flow_markets(
        self,
        *,
        kind: Literal["attention", "views"] | None = None,
        cursor: str | None = None,
    ) -> Any:
        query: dict[str, Any] = {}
        if kind is not None:
            query["kind"] = kind
        if cursor is not None:
            query["cursor"] = cursor
        return await self.request("GET", "/api/dee/flow-markets/", query=query or None)

    async def backtest(self, body: Mapping[str, Any], *, timeout: float | None = None) -> Any:
        return await self.request("POST", "/api/dee/backtest/", body=dict(body), timeout=timeout)

    async def get_backtest(self, backtest_id: str, *, timeout: float | None = None) -> Any:
        return await self.backtest({"id": backtest_id}, timeout=timeout)

    async def run_backtest(
        self,
        body: Mapping[str, Any],
        *,
        timeout: float = 120.0,
        poll: float = 1.5,
        request_timeout: float | None = None,
    ) -> Any:
        """Start a backtest and poll until no longer queued (or `timeout` seconds elapse).

        A missing `id` gets a new UUIDv4. Returns the last job read, even if still `queued`.
        """
        raw_id = body.get("id")
        job_id = raw_id if isinstance(raw_id, str) and raw_id else str(uuid.uuid4())
        payload = {**dict(body), "id": job_id}
        step = max(0.25, float(poll))
        deadline = time.monotonic() + max(0.0, float(timeout))
        job = await self.backtest(payload, timeout=request_timeout)
        while (
            isinstance(job, Mapping)
            and job.get("status") == "queued"
            and time.monotonic() + step <= deadline
        ):
            await asyncio.sleep(step)
            job = await self.get_backtest(job_id, timeout=request_timeout)
        return job

    async def get_research(self, job_id: str, *, timeout: float | None = None) -> Any:
        return await self.request(
            "GET", "/api/dee/studio-chat/", query={"jobId": job_id}, timeout=timeout
        )

    async def published(self, strategy_id: str | None = None) -> Any:
        query = {"id": strategy_id} if strategy_id is not None else None
        return await self.request("GET", "/api/dee/publish/", query=query)

    async def pm_registry(
        self,
        *,
        category: str | None = None,
        venue: str | None = None,
        limit: int | None = None,
        timeout: float | None = None,
    ) -> Any:
        query: dict[str, Any] = {}
        if category is not None:
            query["category"] = category
        if venue is not None:
            query["venue"] = venue
        if limit is not None:
            query["limit"] = limit
        return await self.request(
            "GET", "/api/dee/pm-registry/", query=query or None, timeout=timeout
        )


class _AsyncMarketsHelper:
    def __init__(self, core: AsyncEndpointClient) -> None:
        self._core = core

    async def list(self, query: Mapping[str, Any] | None = None) -> Any:
        return await self._core.request("GET", "/v1/markets", query=query)

    async def get(self, market_id: str) -> Any:
        return await self._core.request("GET", "/v1/markets/{id}", path_params={"id": market_id})

    async def categories(self) -> Any:
        return await self._core.request("GET", "/v1/markets/categories")


class _AsyncAuthHelper:
    def __init__(self, core: AsyncEndpointClient) -> None:
        self._core = core

    async def challenge(self, address: str) -> WalletChallenge:
        return _read_challenge(
            await self._core.request("POST", "/v1/auth/challenge", body={"address": address})
        )

    async def verify(self, address: str, nonce: str, signature: str) -> WalletSession:
        return _read_session(
            await self._core.request(
                "POST",
                "/v1/auth/verify",
                body={"address": address, "nonce": nonce, "signature": signature},
            )
        )


class AsyncDefianceClient:
    """Asynchronous client for Defiance Core (`api.defiance.so`) and AI Studio (`defiance.so`)."""

    def __init__(
        self,
        *,
        core_url: str = CORE_URL,
        studio_url: str = STUDIO_URL,
        mcp_url: str = MCP_URL,
        origin: str | None = None,
        wallet_session: AsyncTokenSource | None = None,
        privy_access_token: AsyncTokenSource | None = None,
        privy_identity: AsyncTokenSource | None = None,
        timeout: float | httpx.Timeout = 30.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._cfg = _BaseTransportConfig(
            core_url=core_url,
            studio_url=studio_url,
            origin=origin,
            wallet_session=wallet_session,
            privy_access_token=privy_access_token,
            privy_identity=privy_identity,
        )
        self._http = httpx.AsyncClient(
            follow_redirects=False,
            timeout=timeout,
            transport=transport,
        )
        self._guest_lane_locks: dict[str, asyncio.Lock] = {}
        self.core = AsyncEndpointClient(self, "core")
        self.studio = AsyncStudioClient(self, "studio")
        self.dee = AsyncDeeClient(self)
        self.strategies = AsyncStrategiesClient(self)
        self.mcp = AsyncMcpClient(self, mcp_url)
        self.markets = _AsyncMarketsHelper(self.core)
        self.auth = _AsyncAuthHelper(self.core)

    def _guest_lane_lock(self, path: str) -> asyncio.Lock:
        lock = self._guest_lane_locks.get(path)
        if lock is None:
            lock = asyncio.Lock()
            self._guest_lane_locks[path] = lock
        return lock

    async def aclose(self) -> None:
        await self._http.aclose()

    async def __aenter__(self) -> AsyncDefianceClient:
        return self

    async def __aexit__(self, *_: object) -> None:
        await self.aclose()

    async def _resolve_token(self, credential: str | None) -> str | None:
        if not credential:
            return None
        source = self._cfg.credentials.get(credential)
        if callable(source):
            result = source()
            if inspect.isawaitable(result):
                return await result
            return result
        return source

    def _build_request(
        self,
        method: str,
        url: str,
        *,
        op: Mapping[str, Any],
        token: str | None,
        content: bytes | None,
        accept: str | None,
        timeout: float | httpx.Timeout | None,
    ) -> httpx.Request:
        headers = self._cfg.build_headers(
            url, operation=op, token=token, accept=accept, has_body=content is not None
        )
        self._http.cookies.clear()
        request = self._http.build_request(method.upper(), url, headers=headers, content=content)
        if timeout is not None:
            request.extensions["timeout"] = (
                timeout.as_dict()
                if isinstance(timeout, httpx.Timeout)
                else httpx.Timeout(timeout).as_dict()
            )
        return request

    async def _send(
        self,
        surface: Surface,
        method: str,
        path: str,
        *,
        path_params: Mapping[str, str | int] | None = None,
        query: Mapping[str, Any] | None = None,
        body: Any = None,
        accept: str | None = None,
        timeout: float | httpx.Timeout | None = None,
    ) -> httpx.Response:
        op = _lookup_operation(surface, method, path)
        _validate_request_body(surface, method, path, body)
        url = _request_url(self._cfg.bases[surface], path, path_params=path_params, query=query)
        token = await self._resolve_token(op["credential"])
        content = None if body is None else json.dumps(body).encode("utf-8")

        guest_cookie = (
            _STUDIO_GUEST_COOKIE_LANES.get(path) if surface == "studio" and not token else None
        )
        response: httpx.Response | None = None
        if guest_cookie is not None and not self._cfg.cookies.has_cookie(url, guest_cookie):
            async with self._guest_lane_lock(path):
                if not self._cfg.cookies.has_cookie(url, guest_cookie):
                    request = self._build_request(
                        method,
                        url,
                        op=op,
                        token=token,
                        content=content,
                        accept=accept,
                        timeout=timeout,
                    )
                    response = await self._http.send(request)
                    self._http.cookies.clear()
                    self._cfg.cookies.ingest(url, response.headers.get_list("set-cookie"))
        if response is None:
            request = self._build_request(
                method,
                url,
                op=op,
                token=token,
                content=content,
                accept=accept,
                timeout=timeout,
            )
            response = await self._http.send(request)
            self._http.cookies.clear()
            self._cfg.cookies.ingest(url, response.headers.get_list("set-cookie"))
        _raise_for_status(response)
        return response

    @asynccontextmanager
    async def _stream(
        self,
        surface: Surface,
        method: str,
        path: str,
        *,
        path_params: Mapping[str, str | int] | None = None,
        query: Mapping[str, Any] | None = None,
        body: Any = None,
        accept: str | None = None,
        timeout: float | httpx.Timeout | None = None,
    ) -> AsyncIterator[httpx.Response]:
        op = _lookup_operation(surface, method, path)
        _validate_request_body(surface, method, path, body)
        url = _request_url(self._cfg.bases[surface], path, path_params=path_params, query=query)
        token = await self._resolve_token(op["credential"])
        content = None if body is None else json.dumps(body).encode("utf-8")
        stream_timeout = (
            timeout
            if timeout is not None
            else httpx.Timeout(connect=30.0, read=None, write=30.0, pool=30.0)
        )
        guest_cookie = (
            _STUDIO_GUEST_COOKIE_LANES.get(path) if surface == "studio" and not token else None
        )
        response: httpx.Response | None = None
        try:
            if guest_cookie is not None and not self._cfg.cookies.has_cookie(url, guest_cookie):
                async with self._guest_lane_lock(path):
                    if not self._cfg.cookies.has_cookie(url, guest_cookie):
                        request = self._build_request(
                            method,
                            url,
                            op=op,
                            token=token,
                            content=content,
                            accept=accept,
                            timeout=stream_timeout,
                        )
                        response = await self._http.send(request, stream=True)
                        self._http.cookies.clear()
                        self._cfg.cookies.ingest(url, response.headers.get_list("set-cookie"))
            if response is None:
                request = self._build_request(
                    method,
                    url,
                    op=op,
                    token=token,
                    content=content,
                    accept=accept,
                    timeout=stream_timeout,
                )
                response = await self._http.send(request, stream=True)
                self._http.cookies.clear()
                self._cfg.cookies.ingest(url, response.headers.get_list("set-cookie"))
            if not (200 <= response.status_code < 300):
                raw_body = await response.aread()
                _raise_for_status(response, raw_body=raw_body)
            yield response
        finally:
            if response is not None:
                await response.aclose()

    async def stream_account(
        self,
        *,
        vault: bool | str | None = None,
        portfolio: bool | str | None = None,
        timeout: float | httpx.Timeout | None = None,
    ) -> AsyncIterator[SseEvent]:
        """Async subscribe to `GET /v1/account/stream` SSE snapshots."""
        query: dict[str, Any] = {}
        if vault is not None:
            query["vault"] = vault
        if portfolio is not None:
            query["portfolio"] = portfolio
        async with self.core.stream_raw(
            "GET", "/v1/account/stream", query=query or None, timeout=timeout
        ) as response:
            async for ev in aiter_sse_bytes(response.aiter_bytes()):
                yield ev

    async def stream_dee(
        self, *, timeout: float | httpx.Timeout | None = None
    ) -> AsyncIterator[SseEvent]:
        """Async subscribe to `GET /v1/dee/stream` Core Dee SSE events."""
        async with self.core.stream_raw("GET", "/v1/dee/stream", timeout=timeout) as response:
            async for ev in aiter_sse_bytes(response.aiter_bytes()):
                yield ev

    async def stream_studio_chat(
        self,
        body: Mapping[str, Any],
        *,
        timeout: float | httpx.Timeout | None = None,
    ) -> AsyncIterator[StudioChatChunk]:
        """Async call `POST /api/dee/studio-chat/`, discriminating immediate SSE vs buffered JSON job responses."""
        async with self.studio.stream_raw(
            "POST",
            "/api/dee/studio-chat/",
            body=dict(body),
            accept="text/event-stream, application/json",
            timeout=timeout,
        ) as response:
            media = (response.headers.get("content-type") or "").split(";")[0].strip().lower()
            if media == "text/event-stream":
                async for ev in aiter_sse_bytes(response.aiter_bytes()):
                    yield StudioChatChunk(kind="sse", event=ev)
            else:
                raw = await response.aread()
                payload = json.loads(raw.decode("utf-8")) if raw else None
                yield StudioChatChunk(kind="json", payload=payload)
