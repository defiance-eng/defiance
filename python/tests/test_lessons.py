"""Lessons from running the MCP against production: error advice, FlowGraph checks, the template trap, live fields."""
from __future__ import annotations

import email.utils

import httpx
import pytest

from defiance_sdk import (
    DefianceApiError,
    DefianceClient,
    check_live_action,
    error_advice,
    is_stored_template_report,
    live_action_body,
    parse_usdc_units,
    retry_after_milliseconds,
    validate_flow_graph,
    without_template_id,
)


def _fail(status, body=None, headers=None):
    content = b"" if body is None else httpx.Response(200, json=body).content
    client = DefianceClient(transport=httpx.MockTransport(lambda r: httpx.Response(status, content=content, headers=headers or {})))
    with pytest.raises(DefianceApiError) as info:
        client.core.request("GET", "/v1/config")
    return info.value


def test_errors_carry_a_hint_the_wait_and_the_reason():
    limited = _fail(429, {}, {"Retry-After": "30"})
    assert limited.retry_after_ms == 30_000 and "Wait 30 seconds" in limited.hint
    daily = _fail(429, {"code": "daily_limit", "message": "Daily backtest limit reached."})
    assert "00:00 UTC" in daily.hint and daily.code == "daily_limit"
    assert str(daily).endswith("HTTP 429): Daily backtest limit reached.")
    assert "00:00 UTC" in _fail(429, {"code": "daily_budget_exceeded"}).hint
    assert "guest allowance" in _fail(401, {"code": "ai_sign_in"}).hint
    assert "expired" in _fail(401, {"error": "unauthorized"}).hint
    assert "flow catalog" in _fail(400, {}).hint
    assert "busy" in _fail(503).hint
    explained = _fail(422, {"code": "invalid_flow", "message": "Unknown block type 'data-nope' on node 'a'."})
    assert explained.hint is None and explained.reason == "Unknown block type 'data-nope' on node 'a'."


def test_retry_after_reads_seconds_and_dates():
    assert retry_after_milliseconds("2") == 2000
    assert retry_after_milliseconds(email.utils.formatdate(61, usegmt=True), now_ms=1000) == 60_000
    assert retry_after_milliseconds("soon") is None
    assert error_advice(200, {}, None) == {}


def test_flow_checks_and_the_template_trap():
    graph = {"id": "g", "name": "g", "version": 1, "templateId": "cs-vol-mom-ls",
             "nodes": [{"id": "a", "type": "data-nope", "x": 0, "y": 0, "params": {}}], "edges": []}
    assert validate_flow_graph(graph) == []
    assert validate_flow_graph(graph, check_node_types=True) == ["node a has a type not in the flow catalog: data-nope"]
    out = without_template_id(graph)
    assert "templateId" not in out and graph["templateId"] == "cs-vol-mom-ls"
    out["nodes"][0]["params"]["x"] = 1
    assert graph["nodes"][0]["params"] == {}
    assert is_stored_template_report(graph, {"engine_version": "cs-vol-mom-ls-v1"})
    assert not is_stored_template_report(graph, {"engine_version": "flow-parquet-fast-v11"})
    assert not is_stored_template_report(out, {"engine_version": "cs-vol-mom-ls-v1"})


def test_live_fields_people_get_wrong():
    assert check_live_action({"action": "execute_live", "venue": "hyperliquid", "instrument": "BTC", "side": "buy", "notionalUsd": 10.5}) == []
    assert "not 'buy' or 'sell'" in "".join(check_live_action({"action": "close_position", "venue": "hyperliquid", "instrument": "BTC", "side": "sell", "notionalUsd": 10}))
    assert "must be a string" in "".join(check_live_action({"action": "cancel_live", "venue": "hyperliquid", "instrument": "BTC", "orderId": 631068621852}))
    assert "instrument is required" in "".join(check_live_action({"action": "cancel_live", "venue": "hyperliquid", "orderId": "7"}))
    assert check_live_action({"action": "route_agent_capital", "venue": "hyperliquid", "amountUnits": parse_usdc_units(12)}) == []
    for units in ("12", "12.00", "999999", 12000000):
        assert "6 decimals" in "".join(check_live_action({"action": "route_agent_capital", "venue": "hyperliquid", "amountUnits": units}))
    with pytest.raises(ValueError, match="Invalid execute_live"):
        live_action_body({"action": "execute_live", "venue": "kraken", "instrument": "", "side": "long", "notionalUsd": -1})
