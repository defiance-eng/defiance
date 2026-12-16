"""Sync and async Streamable HTTP JSON-RPC 2.0 clients for Defiance MCP."""
from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
import json
from typing import TYPE_CHECKING, Any
from urllib.parse import urlsplit

import httpx

from .errors import DefianceApiError

if TYPE_CHECKING:
    from .client import AsyncDefianceClient, DefianceClient

MCP_URL = "https://mcp.defiance.so/mcp"

_LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


def validate_mcp_url(value: str) -> str:
    parsed = urlsplit(value)
    hostname = parsed.hostname or ""
    local = hostname in _LOCAL_HOSTS
    if (
        (parsed.scheme != "https" and not (parsed.scheme == "http" and local))
        or parsed.username is not None
        or parsed.password is not None
        or parsed.query != ""
        or parsed.fragment != ""
        or not parsed.netloc
    ):
        raise ValueError("Expected an HTTPS MCP URL, or a loopback HTTP URL")
    return value


@dataclass(frozen=True, slots=True)
class McpCallResult:
    content: list[dict[str, Any]]
    structured_content: Any
    is_error: bool
    text: str
    data: Any


def _map_rpc_error_status(code: int, message: str) -> int:
    if code == -32001:
        return 401
    if code == -32601:
        return 404
    if code == -32000 and "rate limit" in message.lower():
        return 429
    return 400


def _extract_rpc_envelope(content_type: str, raw: str, expected_id: int) -> dict[str, Any]:
    if "text/event-stream" in content_type.lower():
        fallback: dict[str, Any] | None = None
        for block in raw.replace("\r\n", "\n").split("\n\n"):
            data_lines = [
                line[5:].lstrip()
                for line in block.split("\n")
                if line.startswith("data:")
            ]
            payload = "\n".join(data_lines).strip()
            if not payload:
                continue
            try:
                parsed = json.loads(payload)
            except json.JSONDecodeError:
                continue
            if isinstance(parsed, dict) and ("result" in parsed or "error" in parsed):
                if parsed.get("id") == expected_id:
                    return parsed
                fallback = parsed
        if fallback is None:
            raise ValueError("MCP stream ended without a JSON-RPC response")
        return fallback
    parsed = json.loads(raw)
    if not isinstance(parsed, dict):
        raise ValueError("Expected JSON-RPC object response from MCP server")
    return parsed


def _decode_response(response: httpx.Response, expected_id: int) -> Any:
    retry_after = response.headers.get("retry-after")
    content_type = response.headers.get("content-type") or ""
    raw = response.text

    if not response.is_success:
        detail: Any = raw or None
        if raw:
            try:
                detail = json.loads(raw)
            except json.JSONDecodeError:
                detail = raw
        raise DefianceApiError(response.status_code, detail, retry_after, raw)

    envelope = _extract_rpc_envelope(content_type, raw, expected_id)
    err_obj = envelope.get("error")
    if isinstance(err_obj, dict):
        code = err_obj.get("code")
        msg = err_obj.get("message")
        status = _map_rpc_error_status(
            code if isinstance(code, int) else -32000,
            msg if isinstance(msg, str) else "MCP request failed",
        )
        raise DefianceApiError(status, err_obj, retry_after, raw)
    return envelope.get("result")


def _parse_call_result(result: Any) -> McpCallResult:
    obj = result if isinstance(result, dict) else {}
    raw_content = obj.get("content")
    content = [item for item in raw_content if isinstance(item, dict)] if isinstance(raw_content, list) else []
    structured = obj.get("structuredContent")
    is_error = bool(obj.get("isError"))
    text = "\n".join(
        item["text"]
        for item in content
        if item.get("type") == "text" and isinstance(item.get("text"), str)
    )
    data: Any = structured
    if data is None and text.strip():
        try:
            data = json.loads(text.strip())
        except json.JSONDecodeError:
            data = None
    return McpCallResult(
        content=content,
        structured_content=structured,
        is_error=is_error,
        text=text,
        data=data,
    )


def _unwrap_call_result(parsed: McpCallResult) -> Any:
    if parsed.is_error:
        body = parsed.data if parsed.data is not None else {"error": parsed.text or "MCP tool returned an error"}
        raise DefianceApiError(400, body, None, parsed.text)
    return parsed.data if parsed.data is not None else parsed.text


def _build_mcp_request(
    http: httpx.Client | httpx.AsyncClient,
    endpoint: str,
    *,
    req_id: int,
    method: str,
    params: Mapping[str, Any],
    token: str | None,
    timeout: float | httpx.Timeout | None,
) -> httpx.Request:
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    payload = json.dumps(
        {
            "jsonrpc": "2.0",
            "id": req_id,
            "method": method,
            "params": dict(params),
        }
    ).encode("utf-8")
    request = http.build_request("POST", endpoint, headers=headers, content=payload)
    if timeout is not None:
        request.extensions["timeout"] = (
            timeout.as_dict()
            if isinstance(timeout, httpx.Timeout)
            else httpx.Timeout(timeout).as_dict()
        )
    return request


class McpClient:
    """Synchronous Streamable HTTP MCP client for calling any Defiance MCP tool."""

    def __init__(self, client: DefianceClient, endpoint: str = MCP_URL) -> None:
        self._client = client
        self.endpoint = validate_mcp_url(endpoint)
        self._next_id = 1

    def rpc(
        self,
        method: str,
        params: Mapping[str, Any] | None = None,
        *,
        timeout: float | httpx.Timeout | None = None,
    ) -> Any:
        clean = method.strip()
        if not clean:
            raise ValueError("MCP JSON-RPC method must not be empty")
        req_id = self._next_id
        self._next_id += 1
        token = self._client._resolve_token("walletSession")
        request = _build_mcp_request(
            self._client._http,
            self.endpoint,
            req_id=req_id,
            method=clean,
            params=params or {},
            token=token,
            timeout=timeout,
        )
        response = self._client._http.send(request)
        return _decode_response(response, req_id)

    def list_tools(self, *, timeout: float | httpx.Timeout | None = None) -> list[dict[str, Any]]:
        result = self.rpc("tools/list", {}, timeout=timeout)
        tools = result.get("tools") if isinstance(result, dict) else None
        return [t for t in tools if isinstance(t, dict)] if isinstance(tools, list) else []

    def call_raw(
        self,
        name: str,
        arguments: Mapping[str, Any] | None = None,
        *,
        timeout: float | httpx.Timeout | None = None,
    ) -> McpCallResult:
        clean = name.strip()
        if not clean:
            raise ValueError("MCP tool name must not be empty")
        result = self.rpc(
            "tools/call",
            {"name": clean, "arguments": dict(arguments or {})},
            timeout=timeout,
        )
        return _parse_call_result(result)

    def call(
        self,
        name: str,
        arguments: Mapping[str, Any] | None = None,
        *,
        timeout: float | httpx.Timeout | None = None,
    ) -> Any:
        return _unwrap_call_result(self.call_raw(name, arguments, timeout=timeout))


class AsyncMcpClient:
    """Asynchronous Streamable HTTP MCP client for calling any Defiance MCP tool."""

    def __init__(self, client: AsyncDefianceClient, endpoint: str = MCP_URL) -> None:
        self._client = client
        self.endpoint = validate_mcp_url(endpoint)
        self._next_id = 1

    async def rpc(
        self,
        method: str,
        params: Mapping[str, Any] | None = None,
        *,
        timeout: float | httpx.Timeout | None = None,
    ) -> Any:
        clean = method.strip()
        if not clean:
            raise ValueError("MCP JSON-RPC method must not be empty")
        req_id = self._next_id
        self._next_id += 1
        token = await self._client._resolve_token("walletSession")
        request = _build_mcp_request(
            self._client._http,
            self.endpoint,
            req_id=req_id,
            method=clean,
            params=params or {},
            token=token,
            timeout=timeout,
        )
        response = await self._client._http.send(request)
        return _decode_response(response, req_id)

    async def list_tools(self, *, timeout: float | httpx.Timeout | None = None) -> list[dict[str, Any]]:
        result = await self.rpc("tools/list", {}, timeout=timeout)
        tools = result.get("tools") if isinstance(result, dict) else None
        return [t for t in tools if isinstance(t, dict)] if isinstance(tools, list) else []

    async def call_raw(
        self,
        name: str,
        arguments: Mapping[str, Any] | None = None,
        *,
        timeout: float | httpx.Timeout | None = None,
    ) -> McpCallResult:
        clean = name.strip()
        if not clean:
            raise ValueError("MCP tool name must not be empty")
        result = await self.rpc(
            "tools/call",
            {"name": clean, "arguments": dict(arguments or {})},
            timeout=timeout,
        )
        return _parse_call_result(result)

    async def call(
        self,
        name: str,
        arguments: Mapping[str, Any] | None = None,
        *,
        timeout: float | httpx.Timeout | None = None,
    ) -> Any:
        return _unwrap_call_result(await self.call_raw(name, arguments, timeout=timeout))
