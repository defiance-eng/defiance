from __future__ import annotations

import json
import httpx
import pytest

from defiance_sdk import AsyncDefianceClient, DefianceApiError, DefianceClient, MCP_URL


def _make_handler(seen: list[dict]):
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        seen.append(
            {
                "url": str(request.url),
                "auth": request.headers.get("authorization"),
                "body": body,
            }
        )
        method = body.get("method")
        req_id = body.get("id")
        if method == "tools/list":
            return httpx.Response(
                200,
                json={
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "tools": [{"name": "defiance_studio_flow_markets", "title": "List Studio Markets"}]
                    },
                },
            )
        if method == "tools/call":
            tool = body["params"]["name"]
            if tool == "defiance_studio_flow_markets":
                return httpx.Response(
                    200,
                    json={
                        "jsonrpc": "2.0",
                        "id": req_id,
                        "result": {"content": [{"type": "text", "text": '[{"asset":"SOL"}]'}]},
                    },
                )
            if tool == "defiance_core_account":
                payload = json.dumps(
                    {
                        "jsonrpc": "2.0",
                        "id": req_id,
                        "result": {
                            "structuredContent": {"ok": True, "args": body["params"]["arguments"]},
                            "content": [{"type": "text", "text": '{"ok":true}'}],
                        },
                    }
                )
                return httpx.Response(
                    200,
                    headers={"content-type": "text/event-stream"},
                    content=f"event: message\ndata: {payload}\n\n".encode("utf-8"),
                )
            if tool == "fail_tool":
                return httpx.Response(
                    200,
                    json={
                        "jsonrpc": "2.0",
                        "id": req_id,
                        "result": {"isError": True, "content": [{"type": "text", "text": '{"error":"bad ticker"}'}]},
                    },
                )
            if tool == "rpc_unauth":
                return httpx.Response(
                    200,
                    json={
                        "jsonrpc": "2.0",
                        "id": req_id,
                        "error": {"code": -32001, "message": "Invalid Bearer token"},
                    },
                )
            return httpx.Response(
                429,
                headers={"retry-after": "6"},
                json={"error": "Rate limit exceeded"},
            )
        return httpx.Response(200, json={"jsonrpc": "2.0", "id": req_id, "result": {"ok": True}})

    return handler


def test_sync_mcp_client() -> None:
    seen: list[dict] = []
    token = "0x" + "ef" * 32
    transport = httpx.MockTransport(_make_handler(seen))

    with DefianceClient(wallet_session=token, transport=transport) as client:
        assert client.mcp.endpoint == MCP_URL
        tools = client.mcp.list_tools()
        assert len(tools) == 1
        assert tools[0]["name"] == "defiance_studio_flow_markets"

        assert client.mcp.call("defiance_studio_flow_markets") == [{"asset": "SOL"}]

        raw = client.mcp.call_raw("defiance_core_account", {"includePositions": True})
        assert not raw.is_error
        assert raw.data == {"ok": True, "args": {"includePositions": True}}

        with pytest.raises(DefianceApiError) as exc:
            client.mcp.call("fail_tool")
        assert exc.value.status == 400
        assert exc.value.reason == "bad ticker"

        with pytest.raises(DefianceApiError) as unauth:
            client.mcp.call("rpc_unauth")
        assert unauth.value.status == 401

        with pytest.raises(DefianceApiError) as limited:
            client.mcp.call("rate_limited")
        assert limited.value.status == 429
        assert limited.value.retry_after_ms == 6000

    assert seen[0]["url"] == MCP_URL
    assert seen[0]["auth"] == f"Bearer {token}"

    with pytest.raises(ValueError):
        DefianceClient(mcp_url="http://example.com/mcp")


@pytest.mark.asyncio
async def test_async_mcp_client() -> None:
    seen: list[dict] = []
    token = "0x" + "12" * 32
    transport = httpx.MockTransport(_make_handler(seen))

    async with AsyncDefianceClient(wallet_session=token, transport=transport) as client:
        tools = await client.mcp.list_tools()
        assert tools[0]["name"] == "defiance_studio_flow_markets"
        assert await client.mcp.call("defiance_studio_flow_markets") == [{"asset": "SOL"}]
        assert await client.mcp.call("defiance_core_account", {"depth": 1}) == {
            "ok": True,
            "args": {"depth": 1},
        }

    assert seen[0]["auth"] == f"Bearer {token}"
