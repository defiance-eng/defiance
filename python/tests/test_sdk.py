"""Comprehensive offline unit & protocol tests for defiance-sdk (Python)."""
from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
import json
import threading
import time
from typing import Any
import uuid

from eth_account import Account
from eth_account.messages import _hash_eip191_message, encode_defunct, encode_typed_data
import httpx
import pytest

from defiance_sdk import (
    CUSTOM_MODEL_ALLOWED_FUNCTIONS,
    CUSTOM_MODEL_FORMULA_VARS,
    DEE_VIEWS_MARKET,
    FLOW_CATALOG_NODES,
    HYPEREVM_CHAIN_ID,
    HYPEREVM_DEPLOYMENT,
    ROUTES,
    AsyncDefianceClient,
    AsyncWalletSessionManager,
    DefianceApiError,
    DefianceClient,
    FlowBuilder,
    WalletSessionManager,
    async_authenticate_with_wallet,
    authenticate_with_wallet,
    build_house_close_typed_data,
    build_house_margin_typed_data,
    build_house_quote_typed_data,
    build_nvda_close_typed_data,
    build_rolling_close_typed_data,
    core_plan,
    defiance_house_domain,
    defiance_nvda_close_domain,
    defiance_rolling_close_domain,
    defiance_vault_domain,
    format_usdc_units,
    iter_sse_bytes,
    normalize_eip712_full_message,
    parse_usdc_units,
    sign_house_quote,
    sign_nvda_close,
    sign_rolling_close,
    sign_typed_data,
    sign_wallet_challenge,
    validate_flow_graph,
)

JOB_UUID = "604687bc-a062-42fd-915b-d8e40c877a6e"
TEST_PRIVATE_KEY = "0x" + "11" * 32
TEST_ACCOUNT = Account.from_key(TEST_PRIVATE_KEY)


def test_routes_manifest_matches_both_specs() -> None:
    assert len(ROUTES["core"]) == 67
    assert len(ROUTES["studio"]) == 36
    assert ROUTES["core"]["GET /v1/markets"] == {"credential": None, "origin": False}
    assert ROUTES["core"]["POST /v1/probabilities"] == {"credential": None, "origin": False}
    assert ROUTES["core"]["GET /v1/account"] == {"credential": "walletSession", "origin": True}
    assert ROUTES["studio"]["GET /api/dee/pm-registry/"] == {"credential": None, "origin": False}
    assert ROUTES["studio"]["POST /api/dee/move/"] == {
        "credential": "privyAccessToken",
        "origin": True,
    }


def test_production_hosts_path_encoding_and_query_cursors() -> None:
    seen: list[tuple[str, str | None]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((str(request.url), request.headers.get("authorization")))
        return httpx.Response(200, json={"items": [], "next": None})

    with DefianceClient(
        wallet_session="private", transport=httpx.MockTransport(handler)
    ) as client:
        client.markets.list({"limit": 7, "q": "A & B"})
        client.markets.get("views:123/456")
        client.studio.flow_markets(kind="views", cursor="abc==")

    assert seen == [
        ("https://api.defiance.so/v1/markets?limit=7&q=A+%26+B", None),
        ("https://api.defiance.so/v1/markets/views%3A123%2F456", None),
        ("https://defiance.so/api/dee/flow-markets/?kind=views&cursor=abc%3D%3D", None),
    ]


def test_rejects_unknown_routes_bad_params_and_insecure_origins() -> None:
    calls = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(200, json={})

    with DefianceClient(transport=httpx.MockTransport(handler)) as client:
        for bad_path in (
            "/v1/admin/context",
            "//other.example/path",
            "https://other.example/",
            "/v1/../healthz",
        ):
            with pytest.raises(ValueError, match="Unknown Defiance operation"):
                client.core.request("GET", bad_path)

        for bad_id in ("", ".", ".."):
            with pytest.raises(ValueError, match="Invalid path parameter"):
                client.markets.get(bad_id)

        with pytest.raises(ValueError, match="Unknown Defiance operation"):
            client.core.request("DELETE", "/v1/markets")

    with pytest.raises(ValueError, match="HTTPS origin"):
        DefianceClient(core_url="http://example.org")
    with pytest.raises(ValueError, match="HTTPS origin"):
        DefianceClient(studio_url="https://defiance.so/subpath")

    # Loopback HTTP is permitted for local dev
    with DefianceClient(
        core_url="http://127.0.0.1:8080",
        studio_url="http://localhost:3000",
        transport=httpx.MockTransport(handler),
    ) as local_client:
        assert local_client._cfg.bases["core"] == "http://127.0.0.1:8080"

    assert calls == 0


def test_credentials_and_origin_only_sent_to_declared_operations() -> None:
    current = "wallet-one"
    seen: list[tuple[str, str | None, str | None]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(
            (
                request.url.path,
                request.headers.get("authorization"),
                request.headers.get("origin"),
            )
        )
        return httpx.Response(200, json={})

    with DefianceClient(
        wallet_session=lambda: current,
        privy_access_token="privy-user",
        transport=httpx.MockTransport(handler),
    ) as client:
        client.core.request("GET", "/v1/account")
        current = "wallet-two"
        client.studio.request("GET", "/api/dee/workspace/")
        client.studio.request("POST", "/api/dee/move/", body={})
        client.studio.request("GET", "/api/dee/vault-stats/")

    assert seen == [
        ("/v1/account", "Bearer wallet-one", "https://defiance.so"),
        ("/api/dee/workspace/", "Bearer wallet-two", "https://defiance.so"),
        ("/api/dee/move/", "Bearer privy-user", "https://defiance.so"),
        ("/api/dee/vault-stats/", None, None),
    ]


def test_guest_backtest_host_only_path_scoped_cookies_and_domain_rejection() -> None:
    seen: list[tuple[str, str | None, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content.decode("utf-8")) if request.content else None
        seen.append((request.url.path, request.headers.get("cookie"), payload))
        if len(seen) == 1:
            return httpx.Response(
                202,
                json={"id": JOB_UUID, "status": "queued"},
                headers=[
                    (
                        "set-cookie",
                        "dee_replay_guest=opaque; Secure; HttpOnly; Path=/api/dee/backtest; Max-Age=86400",
                    ),
                    (
                        "set-cookie",
                        "broad_cookie=leak; Domain=defiance.so; Path=/; Secure",
                    ),
                ],
            )
        return httpx.Response(200, json={"id": JOB_UUID, "status": "done"})

    transport = httpx.MockTransport(handler)
    with DefianceClient(transport=transport) as client:
        job = client.studio.backtest({"id": JOB_UUID, "prompt": "Research BTC"})
        assert job["status"] == "queued"
        done = client.studio.get_backtest(job["id"])
        assert done["status"] == "done"
        client.studio.flow_markets()

    # Separate client must not share cookies
    with DefianceClient(transport=transport) as other_client:
        other_client.studio.get_backtest(JOB_UUID)

    assert seen == [
        ("/api/dee/backtest/", None, {"id": JOB_UUID, "prompt": "Research BTC"}),
        ("/api/dee/backtest/", "dee_replay_guest=opaque", {"id": JOB_UUID}),
        ("/api/dee/flow-markets/", None, None),
        ("/api/dee/backtest/", None, {"id": JOB_UUID}),
    ]


def test_redirects_errors_html_reports_and_204_logout() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/dee/strategies/report/":
            return httpx.Response(
                200, text="<article>Results</article>", headers={"content-type": "text/html"}
            )
        if request.url.path == "/v1/auth/logout":
            return httpx.Response(204)
        if request.url.path == "/api/dee/backtest/":
            return httpx.Response(
                429, json={"code": "ai_limit"}, headers={"retry-after": "30"}
            )
        if request.url.path == "/v1/markets":
            return httpx.Response(308, headers={"location": "https://evil.example/"})
        return httpx.Response(200, json={})

    with DefianceClient(transport=httpx.MockTransport(handler)) as client:
        html = client.studio.request(
            "GET", "/api/dee/strategies/report/", query={"id": "rep-1"}
        )
        assert html == "<article>Results</article>"
        assert client.core.request("POST", "/v1/auth/logout") is None

        with pytest.raises(DefianceApiError) as rate_err:
            client.studio.backtest({"id": JOB_UUID, "prompt": "test"})
        assert rate_err.value.status == 429
        assert rate_err.value.retry_after == "30"
        assert rate_err.value.body == {"code": "ai_limit"}

        with pytest.raises(DefianceApiError) as redir_err:
            client.markets.list()
        assert redir_err.value.status == 308
        assert "redirects are disabled" in str(redir_err.value)


def test_sse_split_crlf_bom_clean_eof_and_studio_chat_discrimination() -> None:
    # Split CRLF with a trailing blank CR terminates event 1; an incomplete/unterminated
    # partial JSON frame at EOF must be discarded per WHATWG SSE §9.2.6.
    chunks = [
        b"\xef\xbb",
        b"\xbf: heartbeat\r",
        b"\nevent: snapshot\r",
        b'\ndata: {"type":"snapshot","data":{"blockNumber":123}}\r\n\r',
        b'\ndata: {"truncated":',
    ]
    events = list(iter_sse_bytes(chunks))
    assert len(events) == 1
    assert events[0].event == "snapshot"
    assert events[0].json() == {"type": "snapshot", "data": {"blockNumber": 123}}

    # Leading UTF-8 BOM right before `event:` must not corrupt the first event name.
    bom_events = list(
        iter_sse_bytes(
            [
                b"\xef",
                b"\xbb\xbf",
                b'event: delta\ndata: {"ok":true}\n\n',
                b'event: partial\ndata: {"incomplete":1}\n',
            ]
        )
    )
    assert len(bom_events) == 1
    assert bom_events[0].event == "delta"
    assert bom_events[0].json() == {"ok": True}

    # Trailing CR completing a blank line at EOF dispatches that completed event.
    cr_eof_events = list(iter_sse_bytes([b'event: done\r\ndata: {"ok":true}\r\n\r']))
    assert len(cr_eof_events) == 1
    assert cr_eof_events[0].event == "done"
    assert cr_eof_events[0].json() == {"ok": True}

    call_num = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_num
        call_num += 1
        if request.url.path == "/v1/account/stream":
            assert request.url.params.get("vault") == "0xabc"
            return httpx.Response(
                200,
                content=b': heartbeat\n\ndata: {"type":"snapshot","data":{"finality":"confirmed"}}\n\n',
                headers={"content-type": "text/event-stream; charset=utf-8"},
            )
        if call_num == 2:
            return httpx.Response(
                200,
                content=b'event: delta\ndata: {"text":"hi"}\n\nevent: done\ndata: {}\n\n',
                headers={"content-type": "text/event-stream"},
            )
        return httpx.Response(
            200,
            json={"jobId": "job.signed", "status": "running"},
            headers={"content-type": "application/json"},
        )

    with DefianceClient(
        wallet_session="0xsession", transport=httpx.MockTransport(handler)
    ) as client:
        account_events = list(client.stream_account(vault="0xabc"))
        assert len(account_events) == 1
        assert account_events[0].json()["type"] == "snapshot"

        sse_chunks = list(client.stream_studio_chat({"prompt": "Explain"}))
        assert [c.kind for c in sse_chunks] == ["sse", "sse"]
        assert sse_chunks[0].event is not None and sse_chunks[0].event.event == "delta"

        json_chunks = list(client.stream_studio_chat({"prompt": "Explain"}))
        assert len(json_chunks) == 1
        assert json_chunks[0].kind == "json"
        assert json_chunks[0].payload == {"jobId": "job.signed", "status": "running"}


@pytest.mark.asyncio
async def test_async_client_streaming_and_session_manager() -> None:
    calls: list[tuple[str, str | None]] = []
    now = int(time.time())

    async def handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.url.path, request.headers.get("authorization")))
        if request.url.path == "/v1/auth/challenge":
            return httpx.Response(
                200,
                json={
                    "message": "Sign in to Defiance\nNonce: n1",
                    "nonce": "n1",
                    "expires": now + 300,
                },
            )
        if request.url.path == "/v1/auth/verify":
            body = json.loads(request.content.decode("utf-8"))
            recovered = Account.recover_message(
                encode_defunct(text="Sign in to Defiance\nNonce: n1"),
                signature=body["signature"],
            )
            assert recovered.lower() == TEST_ACCOUNT.address.lower()
            return httpx.Response(
                200,
                json={
                    "token": "0x" + "aa" * 32,
                    "address": TEST_ACCOUNT.address,
                    "expires": now + 3600,
                },
            )
        if request.url.path == "/v1/dee/stream":
            return httpx.Response(
                200,
                content=b'event: run\ndata: {"seq":1}\n\n',
                headers={"content-type": "text/event-stream"},
            )
        return httpx.Response(200, json={"ok": True})

    transport = httpx.MockTransport(handler)
    async with AsyncDefianceClient(transport=transport) as auth_client:
        mgr = AsyncWalletSessionManager(
            auth_client,
            TEST_ACCOUNT.address,
            lambda msg: sign_wallet_challenge(TEST_ACCOUNT, msg),
        )
        async with AsyncDefianceClient(
            wallet_session=mgr, transport=transport
        ) as authed_client:
            events = [ev async for ev in authed_client.stream_dee()]
            assert len(events) == 1
            assert events[0].event == "run"
            assert events[0].json() == {"seq": 1}
            # Cached session reused on second request & concurrent callers deduplicate sign-in
            await authed_client.core.request("GET", "/v1/account")

        # Concurrent fresh sign-ins must share a single challenge/verify round-trip
        mgr.clear()
        tokens = await asyncio.gather(mgr(), mgr(), mgr())
        assert tokens == ["0x" + "aa" * 32] * 3

    auth_paths = [p for p, _ in calls]
    assert auth_paths == [
        "/v1/auth/challenge",
        "/v1/auth/verify",
        "/v1/dee/stream",
        "/v1/account",
        "/v1/auth/challenge",
        "/v1/auth/verify",
    ]
    assert calls[2][1] == "Bearer " + "0x" + "aa" * 32
    assert calls[3][1] == "Bearer " + "0x" + "aa" * 32


def test_sync_wallet_session_manager_and_authenticate() -> None:
    now = int(time.time())

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/auth/challenge":
            return httpx.Response(
                200,
                json={"message": "Login msg", "nonce": "abc", "expires": now + 300},
            )
        if request.url.path == "/v1/auth/verify":
            return httpx.Response(
                200,
                json={
                    "token": "0x" + "bb" * 32,
                    "address": TEST_ACCOUNT.address,
                    "expires": now + 7200,
                },
            )
        return httpx.Response(200, json={"address": TEST_ACCOUNT.address})

    transport = httpx.MockTransport(handler)
    with DefianceClient(transport=transport) as base_client:
        session = authenticate_with_wallet(
            base_client,
            TEST_ACCOUNT.address,
            lambda msg: sign_wallet_challenge(TEST_PRIVATE_KEY, msg),
        )
        assert session.token == "0x" + "bb" * 32

        mgr = WalletSessionManager(
            base_client,
            TEST_ACCOUNT.address,
            lambda msg: sign_wallet_challenge(TEST_PRIVATE_KEY, msg),
        )
        assert mgr() == "0x" + "bb" * 32
        assert mgr.session is not None


def test_exact_usdc_units_no_rounding() -> None:
    assert parse_usdc_units("1") == "1000000"
    assert parse_usdc_units("12.50") == "12500000"
    assert parse_usdc_units(0.000001) == "1"
    assert parse_usdc_units(Decimal("0.00000100")) == "1"
    assert parse_usdc_units(25) == "25000000"
    # Exact >28-digit inputs must never round under ambient Decimal(prec=28)
    big_str = "123456789012345678901234567890.000001"
    assert parse_usdc_units(big_str) == "123456789012345678901234567890000001"
    assert parse_usdc_units(Decimal(big_str)) == "123456789012345678901234567890000001"
    assert format_usdc_units("12500000") == "12.500000"
    assert format_usdc_units(12_500_000, trim_trailing_zeros=True) == "12.5"
    assert format_usdc_units(-1_000_000, trim_trailing_zeros=True) == "-1"

    for bad in (
        "-1",
        "1.0000001",
        "123456789012345678901234567890.0000001",
        Decimal("123456789012345678901234567890.0000001"),
        0.0000006,
        float("nan"),
        float("inf"),
        True,
    ):
        with pytest.raises(ValueError):
            parse_usdc_units(bad)  # type: ignore[arg-type]


def test_eip712_builders_and_signature_recovery_against_house_v3_and_rolling() -> None:
    assert HYPEREVM_CHAIN_ID == 999
    assert defiance_house_domain()["version"] == "3"
    assert defiance_vault_domain()["version"] == "2"
    assert defiance_rolling_close_domain()["name"] == "DefianceRollingClose"

    quote = {
        "id": "0x" + "01" * 32,
        "user": TEST_ACCOUNT.address,
        "marketId": "0x" + "02" * 32,
        "groupId": 1,
        "termsHash": "0x" + "03" * 32,
        "resolver": HYPEREVM_DEPLOYMENT.house,
        "stake": "10000000",
        "maxPayout": "25000000",
        "entryFee": "100000",
        "maxSettlementFee": "250000",
        "acceptBefore": "1800000000",
        "resolveAfter": "1800003600",
        "refundAfter": "1800086400",
        "nonce": "42",
    }
    typed = build_house_quote_typed_data(quote)
    sig = sign_house_quote(TEST_ACCOUNT, quote)
    assert sig.startswith("0x") and len(sig) == 132

    recovered = Account.recover_message(
        encode_typed_data(full_message=normalize_eip712_full_message(typed)),
        signature=sig,
    )
    assert recovered.lower() == TEST_ACCOUNT.address.lower()

    # Exact Core API typedData JSON with string uints & omitted EIP712Domain
    raw_api_typed_data = {
        "domain": {
            "name": "DefianceHouse",
            "version": "3",
            "chainId": "999",
            "verifyingContract": HYPEREVM_DEPLOYMENT.house,
        },
        "primaryType": "Quote",
        "types": typed["types"],
        "message": quote,
    }
    assert sign_typed_data(TEST_PRIVATE_KEY, raw_api_typed_data) == sig

    # Rolling close uses DefianceRollingClose v1 UsageClose
    usage_close = {
        "quoteId": "0x" + "04" * 32,
        "betId": "0x" + "05" * 32,
        "user": TEST_ACCOUNT.address,
        "termsHash": "0x" + "06" * 32,
        "payout": "15000000",
        "evidenceHash": "0x" + "07" * 32,
        "deadline": "1800009999",
    }
    rc_sig = sign_rolling_close(TEST_ACCOUNT, usage_close)
    rc_typed = build_rolling_close_typed_data(usage_close)
    assert (
        Account.recover_message(
            encode_typed_data(full_message=normalize_eip712_full_message(rc_typed)),
            signature=rc_sig,
        ).lower()
        == TEST_ACCOUNT.address.lower()
    )

    # Forward / NVIDIA close uses DefianceNvdaClose v1 NvdaCloseIntent
    # Cross-checked against defiance-core/src/rolling/forward/lifecycle.rs fixture digest
    assert defiance_nvda_close_domain()["name"] == "DefianceNvdaClose"
    rust_fixture_intent = {
        "id": "0x" + "1" * 64,
        "betId": "0x" + "2" * 64,
        "user": "0x" + "3" * 40,
        "termsHash": "0x" + "4" * 64,
        "ruleHash": "0x3ea21e33badfe85cd8d0115ced57c65df56e8b860d46be865d490f1044eac5ba",
        "deadline": 1800000000,
    }
    rust_fixture_typed = build_nvda_close_typed_data(
        rust_fixture_intent,
        house_address="0x" + "5" * 40,
        chain_id=4663,
    )
    assert rust_fixture_typed["primaryType"] == "NvdaCloseIntent"
    rust_fixture_digest = "0x" + _hash_eip191_message(
        encode_typed_data(full_message=normalize_eip712_full_message(rust_fixture_typed))
    ).hex()
    assert (
        rust_fixture_digest
        == "0x2ee651cc09c7f59227abf0a9cf386e170b8fb97840e7ab50536c03b2728c568d"
    )
    nvda_sig = sign_nvda_close(
        TEST_ACCOUNT,
        rust_fixture_intent,
        house_address="0x" + "5" * 40,
        chain_id=4663,
    )
    assert (
        Account.recover_message(
            encode_typed_data(full_message=normalize_eip712_full_message(rust_fixture_typed)),
            signature=nvda_sig,
        ).lower()
        == TEST_ACCOUNT.address.lower()
    )

    # Validation checks on Close & Margin builders
    close_payload = {
        "id": "0x" + "08" * 32,
        "user": TEST_ACCOUNT.address,
        "payout": "5000000",
        "settlementFee": "50000",
        "evidenceHash": "0x" + "09" * 32,
        "nonce": "7",
        "deadline": "1800009999",
        "stakeToClose": "5000000",
        "requireImmediate": True,
    }
    close_td = build_house_close_typed_data(close_payload)
    assert close_td["primaryType"] == "Close"

    # Reject string "false" for requireImmediate so truthiness cannot invert terms
    with pytest.raises(TypeError, match="requireImmediate must be a bool"):
        build_house_close_typed_data({**close_payload, "requireImmediate": "false"})

    margin_td = build_house_margin_typed_data(
        {
            "id": "0x" + "0a" * 32,
            "user": TEST_ACCOUNT.address,
            "beforeMargin": "1000000",
            "afterMargin": "2000000",
            "nonce": "8",
            "deadline": "1800009999",
        }
    )
    assert margin_td["primaryType"] == "Margin"

    with pytest.raises(ValueError, match="uint8"):
        build_house_quote_typed_data({**quote, "groupId": 256})


def test_flow_builder_and_catalog_completeness() -> None:
    assert len(FLOW_CATALOG_NODES) == 39
    catalog_types = {node.type for node in FLOW_CATALOG_NODES}
    assert "data-flow-feed" in catalog_types
    assert "data-meteora-dlmm" in catalog_types
    assert len(CUSTOM_MODEL_FORMULA_VARS) == 18
    assert len(CUSTOM_MODEL_ALLOWED_FUNCTIONS) == 10

    graph = (
        FlowBuilder("eth-dip", "ETH Dip Buyer")
        .market("eth", can_trade=True)
        .reference("ref-1", "attention", "Ethereum Mindshare")
        .node("n1", "data-eth-candles", {"interval": "1d", "exchange": "binance_spot"})
        .node("n2", "ind-return", {"lookback": 1})
        .node("n3", "act-buy", {"side": "buy", "sizeUsd": 100})
        .connect("n1", "n2")
        .connect("n2", "n3")
        .build()
    )
    assert graph["homeMarket"] == "ETH"
    assert "researchStudy" not in graph
    assert len(graph["nodes"]) == 3
    assert validate_flow_graph(graph) == []

    study_graph = (
        FlowBuilder("flow-study", "Param Study")
        .research_study("parameters")
        .node("n1", "data-meteora-dlmm", {"pool": "SOL-USDC"})
        .node("n2", "act-buy", {"side": "buy", "sizeUsd": 50})
        .connect("n1", "n2")
        .build()
    )
    assert study_graph["researchStudy"] == "parameters"
    assert validate_flow_graph(study_graph) == []

    # Rejects self-loop
    bad_graph = {
        "id": "bad",
        "name": "Bad",
        "nodes": [{"id": "n1", "type": "data-eth-candles", "params": {}}],
        "edges": [{"id": "e1", "from": "n1", "to": "n1"}],
    }
    assert any("self-loop" in err for err in validate_flow_graph(bad_graph))

    # Mutating caller input or one built graph must never leak into other builds
    order_params: dict[str, Any] = {"side": "buy", "sizeUsd": 10}
    builder = (
        FlowBuilder("iso-test", "Isolation Test")
        .market("eth")
        .node("n1", "data-eth-candles", {"interval": "1d"})
        .node("n2", "act-buy", order_params)
        .connect("n1", "n2")
    )
    order_params["sizeUsd"] = 999
    g1 = builder.build()
    g2 = builder.build()
    assert g1["nodes"][1]["params"]["sizeUsd"] == 10
    assert g2["nodes"][1]["params"]["sizeUsd"] == 10

    g2["nodes"][1]["params"]["sizeUsd"] = 200
    g2["edges"][0]["label"] = "mutated"
    g3 = builder.build()
    assert g1["nodes"][1]["params"]["sizeUsd"] == 10
    assert g3["nodes"][1]["params"]["sizeUsd"] == 10
    assert "label" not in g1["edges"][0]
    assert "label" not in g3["edges"][0]


@pytest.mark.asyncio
async def test_concurrent_first_guest_studio_submissions_share_identity() -> None:
    guest_seq = 0
    job_owners: dict[str, str] = {}
    post_cookies: list[str | None] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal guest_seq
        cookie_hdr = request.headers.get("cookie")
        if request.url.path == "/api/dee/studio-chat/" and request.method == "POST":
            post_cookies.append(cookie_hdr)
            await asyncio.sleep(0.02)
            headers: list[tuple[str, str]] = []
            if cookie_hdr and "dee_quant_guest=" in cookie_hdr:
                owner = cookie_hdr.split("dee_quant_guest=", 1)[1].split(";", 1)[0]
            else:
                guest_seq += 1
                owner = f"guest-{guest_seq}"
                headers.append(
                    (
                        "set-cookie",
                        f"dee_quant_guest={owner}; Path=/api/dee/studio-chat; HttpOnly; Secure",
                    )
                )
            job_id = f"job-{len(job_owners) + 1}"
            job_owners[job_id] = owner
            return httpx.Response(
                200,
                json={"jobId": job_id, "status": "running"},
                headers=headers,
            )

        if request.url.path == "/api/dee/studio-chat/" and request.method == "GET":
            job_id = request.url.params.get("jobId", "")
            owner = (
                cookie_hdr.split("dee_quant_guest=", 1)[1].split(";", 1)[0]
                if cookie_hdr and "dee_quant_guest=" in cookie_hdr
                else None
            )
            if job_owners.get(job_id) != owner:
                return httpx.Response(404, json={"error": "not_found"})
            return httpx.Response(200, json={"jobId": job_id, "status": "done"})

        if request.url.path == "/api/dee/flow-markets/":
            return httpx.Response(
                200,
                json=[],
                headers=[("set-cookie", "theme=dark; Path=/; Secure")],
            )

        return httpx.Response(200, json={})

    async with AsyncDefianceClient(transport=httpx.MockTransport(handler)) as client:
        # An unrelated host-only root cookie must not bypass the per-lane guest handshake.
        await client.studio.flow_markets()
        r1, r2 = await asyncio.gather(
            client.studio.request("POST", "/api/dee/studio-chat/", body={"prompt": "A"}),
            client.studio.request("POST", "/api/dee/studio-chat/", body={"prompt": "B"}),
        )
        p1, p2 = await asyncio.gather(
            client.studio.get_research(r1["jobId"]),
            client.studio.get_research(r2["jobId"]),
        )
        assert p1["status"] == "done"
        assert p2["status"] == "done"

    assert guest_seq == 1
    assert post_cookies == ["theme=dark", "dee_quant_guest=guest-1; theme=dark"]

    # Also verify concurrent stream_studio_chat() calls serialize only the initial guest handshake
    stream_guest_seq = 0
    stream_cookies: list[str | None] = []

    async def stream_handler(request: httpx.Request) -> httpx.Response:
        nonlocal stream_guest_seq
        cookie_hdr = request.headers.get("cookie")
        stream_cookies.append(cookie_hdr)
        await asyncio.sleep(0.02)
        headers: list[tuple[str, str]] = [("content-type", "text/event-stream")]
        if not (cookie_hdr and "dee_quant_guest=" in cookie_hdr):
            stream_guest_seq += 1
            headers.append(
                (
                    "set-cookie",
                    f"dee_quant_guest=sg-{stream_guest_seq}; Path=/api/dee/studio-chat; HttpOnly; Secure",
                )
            )
        return httpx.Response(
            200,
            content=b'event: done\ndata: {"ok":true}\n\n',
            headers=headers,
        )

    async def collect_chat(c: AsyncDefianceClient, prompt: str) -> list[str]:
        return [
            ch.event.event
            async for ch in c.stream_studio_chat({"prompt": prompt})
            if ch.kind == "sse" and ch.event is not None
        ]

    async with AsyncDefianceClient(transport=httpx.MockTransport(stream_handler)) as sclient:
        e1, e2 = await asyncio.gather(collect_chat(sclient, "one"), collect_chat(sclient, "two"))
        assert e1 == ["done"]
        assert e2 == ["done"]
    assert stream_guest_seq == 1
    assert stream_cookies == [None, "dee_quant_guest=sg-1"]


def test_threaded_first_guest_backtest_shares_identity() -> None:
    lock = threading.Lock()
    guest_seq = 0
    job_owners: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal guest_seq
        cookie_hdr = request.headers.get("cookie")
        body = json.loads(request.content.decode("utf-8"))
        if "prompt" in body:
            time.sleep(0.02)
            headers: list[tuple[str, str]] = []
            with lock:
                if cookie_hdr and "dee_replay_guest=" in cookie_hdr:
                    owner = cookie_hdr.split("dee_replay_guest=", 1)[1].split(";", 1)[0]
                else:
                    guest_seq += 1
                    owner = f"guest-{guest_seq}"
                    headers.append(
                        (
                            "set-cookie",
                            f"dee_replay_guest={owner}; Path=/api/dee/backtest; HttpOnly; Secure",
                        )
                    )
                job_owners[body["id"]] = owner
            return httpx.Response(202, json={"id": body["id"], "status": "queued"}, headers=headers)

        owner = (
            cookie_hdr.split("dee_replay_guest=", 1)[1].split(";", 1)[0]
            if cookie_hdr and "dee_replay_guest=" in cookie_hdr
            else None
        )
        if job_owners.get(body["id"]) != owner:
            return httpx.Response(404, json={"error": "not_found"})
        return httpx.Response(200, json={"id": body["id"], "status": "done"})

    id1 = "11111111-1111-4111-8111-111111111111"
    id2 = "22222222-2222-4222-8222-222222222222"
    with DefianceClient(transport=httpx.MockTransport(handler)) as client:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(client.studio.backtest, {"id": id1, "prompt": "ETH"})
            f2 = pool.submit(client.studio.backtest, {"id": id2, "prompt": "BTC"})
            f1.result()
            f2.result()
        assert client.studio.get_backtest(id1)["status"] == "done"
        assert client.studio.get_backtest(id2)["status"] == "done"
    assert guest_seq == 1


@pytest.mark.asyncio
async def test_async_and_sync_session_clear_during_inflight_verify() -> None:
    now = int(time.time())
    verify_entered = asyncio.Event()
    release_first_verify = asyncio.Event()
    verify_count = 0

    async def async_handler(request: httpx.Request) -> httpx.Response:
        nonlocal verify_count
        if request.url.path == "/v1/auth/challenge":
            return httpx.Response(
                200,
                json={"message": "Sign in", "nonce": f"n-{verify_count + 1}", "expires": now + 300},
            )
        if request.url.path == "/v1/auth/verify":
            verify_count += 1
            n = verify_count
            if n == 1:
                verify_entered.set()
                await release_first_verify.wait()
            return httpx.Response(
                200,
                json={
                    "token": f"0xtoken-{n}",
                    "address": TEST_ACCOUNT.address,
                    "expires": now + 3600,
                },
            )
        return httpx.Response(200, json={})

    async with AsyncDefianceClient(transport=httpx.MockTransport(async_handler)) as auth_client:
        mgr = AsyncWalletSessionManager(
            auth_client,
            TEST_ACCOUNT.address,
            lambda msg: sign_wallet_challenge(TEST_ACCOUNT, msg),
        )
        first_task = asyncio.create_task(mgr.get_token())
        await verify_entered.wait()
        mgr.clear()
        release_first_verify.set()
        tok1 = await first_task
        assert tok1 == "0xtoken-1"
        assert mgr.session is None

        tok2 = await mgr.get_token()
        assert tok2 == "0xtoken-2"
        assert mgr.session is not None and mgr.session.token == "0xtoken-2"
        assert verify_count == 2

    # Sync WalletSessionManager: clear() invoked mid-sign must not deadlock or repopulate cache
    sync_verify_count = 0

    def sync_handler(request: httpx.Request) -> httpx.Response:
        nonlocal sync_verify_count
        if request.url.path == "/v1/auth/challenge":
            return httpx.Response(
                200, json={"message": "Sign in", "nonce": "n", "expires": now + 300}
            )
        sync_verify_count += 1
        return httpx.Response(
            200,
            json={
                "token": f"0xsync-{sync_verify_count}",
                "address": TEST_ACCOUNT.address,
                "expires": now + 3600,
            },
        )

    with DefianceClient(transport=httpx.MockTransport(sync_handler)) as sync_client:
        cleared_once = False
        sync_mgr: WalletSessionManager

        def sign_and_clear_once(msg: str) -> str:
            nonlocal cleared_once
            if not cleared_once:
                cleared_once = True
                sync_mgr.clear()
            return sign_wallet_challenge(TEST_ACCOUNT, msg)

        sync_mgr = WalletSessionManager(sync_client, TEST_ACCOUNT.address, sign_and_clear_once)
        assert sync_mgr.get_token() == "0xsync-1"
        assert sync_mgr.session is None
        assert sync_mgr.get_token() == "0xsync-2"
        assert sync_mgr.session is not None and sync_mgr.session.token == "0xsync-2"
        assert sync_verify_count == 2


@pytest.mark.asyncio
async def test_close_position_rejects_invalid_close_fraction_before_network() -> None:
    calls = 0

    def sync_handler(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(200, json={"ok": True})

    async def async_handler(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(200, json={"ok": True})

    bad_fractions: list[Any] = [0.01, 0, -0.5, 1.01, float("nan"), float("inf"), True, None, "0.5"]
    with DefianceClient(wallet_session="0xtok", transport=httpx.MockTransport(sync_handler)) as client:
        for bad in bad_fractions:
            with pytest.raises(ValueError, match="closeFraction"):
                client.studio.request(
                    "POST",
                    "/api/dee/strategies/",
                    body={
                        "action": "close_position",
                        "venue": "hyperliquid",
                        "instrument": "ETH",
                        "side": "long",
                        "notionalUsd": 100,
                        "closeFraction": bad,
                    },
                )
        assert calls == 0
        # Omitted closeFraction (full close) and valid bounds [0.1, 1] pass through
        client.studio.request(
            "POST",
            "/api/dee/strategies/",
            body={
                "action": "close_position",
                "venue": "hyperliquid",
                "instrument": "ETH",
                "side": "long",
                "notionalUsd": 100,
            },
        )
        client.studio.request(
            "POST",
            "/api/dee/strategies/",
            body={
                "action": "close_position",
                "venue": "hyperliquid",
                "instrument": "ETH",
                "side": "long",
                "notionalUsd": 100,
                "closeFraction": 0.1,
            },
        )
        client.studio.request(
            "POST",
            "/api/dee/strategies/",
            body={
                "action": "close_position",
                "venue": "hyperliquid",
                "instrument": "ETH",
                "side": "long",
                "notionalUsd": 100,
                "closeFraction": 1,
            },
        )
        assert calls == 3

    async with AsyncDefianceClient(
        wallet_session="0xtok", transport=httpx.MockTransport(async_handler)
    ) as aclient:
        with pytest.raises(ValueError, match="closeFraction"):
            await aclient.studio.request(
                "POST",
                "/api/dee/strategies/",
                body={
                    "action": "close_position",
                    "venue": "hyperliquid",
                    "instrument": "ETH",
                    "side": "long",
                    "notionalUsd": 100,
                    "closeFraction": 0.05,
                },
            )
        assert calls == 3


@pytest.mark.asyncio
async def test_studio_pm_registry_sync_and_async_are_public() -> None:
    seen: list[tuple[str, str | None]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((str(request.url), request.headers.get("authorization")))
        return httpx.Response(200, json={"ok": True, "pairs": []})

    async def async_handler(request: httpx.Request) -> httpx.Response:
        seen.append((str(request.url), request.headers.get("authorization")))
        return httpx.Response(200, json={"ok": True, "pairs": []})

    with DefianceClient(
        wallet_session="private", transport=httpx.MockTransport(handler)
    ) as client:
        assert client.studio.pm_registry(category="crypto", venue="kalshi", limit=15)["ok"] is True
        assert client.studio.pm_registry()["ok"] is True

    async with AsyncDefianceClient(
        wallet_session="private", transport=httpx.MockTransport(async_handler)
    ) as aclient:
        assert (
            await aclient.studio.pm_registry(category="macro", venue="polymarket", limit=20)
        )["ok"] is True

    assert seen == [
        ("https://defiance.so/api/dee/pm-registry/?category=crypto&venue=kalshi&limit=15", None),
        ("https://defiance.so/api/dee/pm-registry/", None),
        ("https://defiance.so/api/dee/pm-registry/?category=macro&venue=polymarket&limit=20", None),
    ]


def test_dee_core_plan_strips_extra_market_fields_without_mutating() -> None:
    original: dict[str, Any] = {
        "market": {
            "kind": "compute",
            "product": "equity-nvda",
            "marketId": "nvda-fwd",
            "name": "NVIDIA",
            "maxLeverage": 5,
            "extra": "drop-me",
        },
        "strategy": "often",
        "cash": "50000000",
        "size": {"min": "5000000", "max": "10000000"},
        "side": "long",
    }
    stripped = core_plan(original)
    assert stripped["market"] == {
        "kind": "compute",
        "product": "equity-nvda",
        "marketId": "nvda-fwd",
        "name": "NVIDIA",
    }
    assert original["market"]["maxLeverage"] == 5
    assert original["market"]["extra"] == "drop-me"


@pytest.mark.asyncio
async def test_dee_markets_ordering_batching_cache_and_isolation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[str, str]] = []
    products_all = [f"p-{i}" for i in range(18)]

    def build_response(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        calls.append((request.method, str(request.url)))
        if path == "/v1/games/mindshare/attention":
            return httpx.Response(
                200,
                json={
                    "markets": [
                        {"id": "skip-kind", "kind": "other", "buyable": True, "displayName": "Skip", "share": 99},
                        {"id": "skip-buy", "kind": "attention-linear-daily-v1", "buyable": False, "displayName": "No", "share": 99},
                        {"id": "m-nan", "kind": "attention-linear-daily-v1", "buyable": True, "a": "NaNTopic", "share": "not-a-num"},
                        {"id": "m-bool", "kind": "attention-linear-daily-v1", "buyable": True, "topics": [{"name": "BoolTopic"}], "share": True},
                        {"id": "m-mid", "kind": "attention-linear-daily-v1", "buyable": True, "displayName": "Mid", "share": 12.5},
                        {"id": "m-top", "kind": "attention-linear-daily-v1", "buyable": True, "displayName": "Top", "share": 40},
                    ]
                },
            )
        if path == "/v1/markets":
            cursor = request.url.params.get("cursor")
            if cursor is None:
                return httpx.Response(
                    200,
                    json={
                        "items": [{"product": p} for p in products_all[:10]] + [{"product": "p-0"}],
                        "nextCursor": "page-2",
                    },
                )
            return httpx.Response(
                200,
                json={"items": [{"product": p} for p in products_all[10:]], "nextCursor": None},
            )
        if path == "/v1/indices":
            requested = request.url.params["products"].split(",")
            items = []
            for p in requested:
                if p == "p-1":
                    items.append({"product": p, "id": f"id-{p}", "name": "Disabled", "tradingEnabled": False, "status": "ready"})
                elif p in ("p-0", "p-17"):
                    items.append({"product": p, "id": f"id-{p}", "name": f"Name {p}", "tradingEnabled": True, "status": "ready", "maxLeverage": 5})
                else:
                    items.append({"product": p, "id": f"id-{p}", "name": f"Name {p}", "tradingEnabled": True, "status": "paused"})
            return httpx.Response(200, json={"items": items})
        raise AssertionError(f"unexpected path {path}")

    now = [100.0]
    monkeypatch.setattr("defiance_sdk.dee.time.monotonic", lambda: now[0])

    with DefianceClient(transport=httpx.MockTransport(build_response)) as client:
        first = client.dee.markets()
        # Site order: top 2 mindshare, New posts, first compute, rest mindshare, rest compute
        assert [m["marketId"] for m in first] == ["m-top", "m-mid", "new", "id-p-0", "m-nan", "m-bool", "id-p-17"]
        assert first[2] == DEE_VIEWS_MARKET
        assert first[3]["maxLeverage"] == 5
        assert len([u for _, u in calls if "/v1/indices" in u]) == 2  # 16 + 2 batching

        # Cache hit within 60s and caller mutation cannot poison cache
        first[0]["name"] = "MUTATED"
        count_before = len(calls)
        second = client.dee.markets()
        assert len(calls) == count_before
        assert second[0]["name"] == "Top"

        # Explicit refresh reloads even inside TTL
        client.dee.markets(refresh=True)
        assert len(calls) > count_before

        # Expiry after 60s reloads automatically
        count_after_refresh = len(calls)
        now[0] += 61.0
        client.dee.markets()
        assert len(calls) > count_after_refresh

    async def async_handler(request: httpx.Request) -> httpx.Response:
        return build_response(request)

    async with AsyncDefianceClient(transport=httpx.MockTransport(async_handler)) as aclient:
        amarkets = await aclient.dee.markets()
        assert [m["marketId"] for m in amarkets] == ["m-top", "m-mid", "new", "id-p-0", "m-nan", "m-bool", "id-p-17"]


def test_dee_markets_caps_pages_at_5_and_results_at_40() -> None:
    market_pages = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal market_pages
        if request.url.path == "/v1/games/mindshare/attention":
            return httpx.Response(
                200,
                json={
                    "markets": [
                        {"id": f"m-{i}", "kind": "attention-linear-daily-v1", "buyable": True, "displayName": f"M{i}", "share": 100 - i}
                        for i in range(50)
                    ]
                },
            )
        if request.url.path == "/v1/markets":
            market_pages += 1
            return httpx.Response(200, json={"items": [], "nextCursor": f"forever-{market_pages}"})
        raise AssertionError(f"unexpected {request.url}")

    with DefianceClient(transport=httpx.MockTransport(handler)) as client:
        out = client.dee.markets()
        assert market_pages == 5
        assert len(out) == 40


@pytest.mark.asyncio
async def test_dee_state_runs_chat_replay_and_command_sync_and_async() -> None:
    recorded: list[tuple[str, str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8")) if request.content else None
        recorded.append((request.method, str(request.url), body))
        p = request.url.path
        if p == "/v1/dee":
            return httpx.Response(200, json={"enabled": True, "cash": "12345678"})
        if p == "/v1/dee/runs":
            return httpx.Response(200, json={"runs": [{"id": "r1"}]})
        if p == "/v1/dee/runs/r1/trades":
            return httpx.Response(200, json={"trades": []})
        if p == "/v1/dee/runs/r1/events":
            return httpx.Response(200, json={"events": [{"seq": 1}]})
        if p == "/v1/games/mindshare/attention":
            return httpx.Response(200, json={"markets": []})
        if p == "/v1/markets":
            return httpx.Response(200, json={"items": [], "nextCursor": None})
        if p == "/api/dee/chat/":
            return httpx.Response(200, json={"reply": "Hello", "control": "pause"})
        if p == "/v1/dee/replay":
            return httpx.Response(200, json={"rounds": 4})
        if p == "/v1/dee/commands":
            return httpx.Response(200, json={"id": body["id"], "status": "accepted"})
        raise AssertionError(f"unexpected {p}")

    async def async_handler(request: httpx.Request) -> httpx.Response:
        return handler(request)

    plan_with_lev: dict[str, Any] = {
        "market": {"kind": "compute", "product": "nvda", "marketId": "nvda-1", "name": "NVIDIA", "maxLeverage": 5},
        "strategy": "often",
        "cash": "10000000",
        "size": {"min": "1000000", "max": "2000000"},
        "side": "long",
    }
    note_input = {"text": "Avoid overnight"}

    with DefianceClient(wallet_session="0xtok", transport=httpx.MockTransport(handler)) as client:
        assert client.dee.state()["cash"] == "12345678"
        assert client.dee.runs()["runs"][0]["id"] == "r1"
        assert client.dee.run_trades("r1") == {"trades": []}
        client.dee.run_events("r1")
        client.dee.run_events("r1", after=0)
        assert recorded[-2][1].endswith("/v1/dee/runs/r1/events")
        assert recorded[-1][1].endswith("/v1/dee/runs/r1/events?after=0")

        reply = client.dee.chat(
            "Status?",
            history=[{"role": "user", "text": "Hi"}],
        )
        assert reply["reply"] == "Hello"
        chat_body = recorded[-1][2]
        assert chat_body["text"] == "Status?"
        assert chat_body["available"] == "12345678"
        assert chat_body["state"] == {"enabled": True, "cash": "12345678"}
        assert chat_body["markets"] == [DEE_VIEWS_MARKET]
        assert chat_body["history"] == [{"role": "user", "text": "Hi"}]

        # Explicit state=None skips GET /v1/dee and omits available
        before_none = len(recorded)
        client.dee.chat("No state", state=None)
        assert not any("/v1/dee" in u for _, u, _ in recorded[before_none:])
        assert recorded[-1][2]["state"] is None
        assert "available" not in recorded[-1][2]

        # Replay strips maxLeverage without mutating caller dict
        assert client.dee.replay(plan_with_lev) == {"rounds": 4}
        assert "maxLeverage" not in recorded[-1][2]["plan"]["market"]
        assert plan_with_lev["market"]["maxLeverage"] == 5

        # Command: start auto-generates UUIDv4 id and strips maxLeverage
        start_res = client.dee.command({"kind": "start", "plan": plan_with_lev})
        assert uuid.UUID(start_res["id"]).version == 4
        assert "maxLeverage" not in recorded[-1][2]["plan"]["market"]
        assert plan_with_lev["market"]["maxLeverage"] == 5

        # Command: remember defaults note.source to "person" without mutating caller dict
        rem_res = client.dee.command({"id": "cmd-1", "kind": "remember", "note": note_input})
        assert rem_res["id"] == "cmd-1"
        assert recorded[-1][2]["note"] == {"text": "Avoid overnight", "source": "person"}
        assert "source" not in note_input

        # Command: remember keeps explicit source="chat"; forget does not invent source
        client.dee.command({"id": "cmd-2", "kind": "remember", "note": {"text": "x", "source": "chat"}})
        assert recorded[-1][2]["note"]["source"] == "chat"
        client.dee.command({"id": "cmd-3", "kind": "forget", "note": {"id": "n-1"}})
        assert recorded[-1][2]["note"] == {"id": "n-1"}

    # Refused session on GET /v1/dee aborts chat BEFORE any market requests
    refused_paths: list[str] = []

    def refuse_handler(request: httpx.Request) -> httpx.Response:
        refused_paths.append(request.url.path)
        return httpx.Response(403, json={"error": "Dee isn't open to this account"})

    with DefianceClient(wallet_session="0xtok", transport=httpx.MockTransport(refuse_handler)) as denied:
        with pytest.raises(DefianceApiError) as exc_info:
            denied.dee.chat("Hello")
        assert exc_info.value.status == 403
    assert refused_paths == ["/v1/dee"]

    async with AsyncDefianceClient(
        wallet_session="0xtok", transport=httpx.MockTransport(async_handler)
    ) as aclient:
        assert (await aclient.dee.chat("Async hi"))["reply"] == "Hello"
        assert (await aclient.dee.replay(plan_with_lev)) == {"rounds": 4}
        assert "maxLeverage" not in recorded[-1][2]["plan"]["market"]
        ares = await aclient.dee.command({"kind": "remember", "note": {"text": "Async note"}})
        assert uuid.UUID(ares["id"]).version == 4
        assert recorded[-1][2]["note"]["source"] == "person"


@pytest.mark.asyncio
async def test_studio_run_backtest_sync_and_async(monkeypatch: pytest.MonkeyPatch) -> None:
    clock = [0.0]
    sleeps: list[float] = []

    def fake_sleep(seconds: float) -> None:
        sleeps.append(seconds)
        clock[0] += seconds

    async def fake_async_sleep(seconds: float) -> None:
        sleeps.append(seconds)
        clock[0] += seconds

    monkeypatch.setattr("defiance_sdk.client.time.monotonic", lambda: clock[0])
    monkeypatch.setattr("defiance_sdk.client.time.sleep", fake_sleep)
    monkeypatch.setattr("defiance_sdk.client.asyncio.sleep", fake_async_sleep)

    bodies: list[dict[str, Any]] = []
    polls_until_done = [2]

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        bodies.append(body)
        if "prompt" in body:
            return httpx.Response(202, json={"id": body["id"], "status": "queued"})
        polls_until_done[0] -= 1
        status = "done" if polls_until_done[0] <= 0 else "queued"
        return httpx.Response(200, json={"id": body["id"], "status": status})

    async def async_handler(request: httpx.Request) -> httpx.Response:
        return handler(request)

    with DefianceClient(transport=httpx.MockTransport(handler)) as client:
        # Auto-generates UUIDv4 when id omitted; clamps poll floor to 0.25s; stops once done
        done = client.studio.run_backtest({"prompt": "Backtest ETH"}, timeout=10, poll=0.05)
        assert done["status"] == "done"
        assert uuid.UUID(done["id"]).version == 4
        assert bodies[1] == {"id": done["id"]}
        assert sleeps == [0.25, 0.25]

        # Returns queued when timeout budget runs out
        sleeps.clear()
        polls_until_done[0] = 99
        still_queued = client.studio.run_backtest(
            {"id": JOB_UUID, "prompt": "Slow job"}, timeout=3.0, poll=1.5
        )
        assert still_queued == {"id": JOB_UUID, "status": "queued"}
        assert sleeps == [1.5, 1.5]

        # timeout=0 returns initial queued job with zero sleeps
        sleeps.clear()
        immediate = client.studio.run_backtest({"id": JOB_UUID, "prompt": "No wait"}, timeout=0)
        assert immediate["status"] == "queued"
        assert sleeps == []

    sleeps.clear()
    polls_until_done[0] = 1
    async with AsyncDefianceClient(transport=httpx.MockTransport(async_handler)) as aclient:
        adone = await aclient.studio.run_backtest({"prompt": "Async ETH"}, timeout=10, poll=1.5)
        assert adone["status"] == "done"
        assert sleeps == [1.5]


@pytest.mark.asyncio
async def test_strategies_client_sync_and_async(monkeypatch: pytest.MonkeyPatch) -> None:
    clock = [0.0]
    sleeps: list[float] = []

    def fake_sleep(seconds: float) -> None:
        sleeps.append(seconds)
        clock[0] += seconds

    async def fake_async_sleep(seconds: float) -> None:
        sleeps.append(seconds)
        clock[0] += seconds

    monkeypatch.setattr("defiance_sdk.strategies.time.monotonic", lambda: clock[0])
    monkeypatch.setattr("defiance_sdk.strategies.time.sleep", fake_sleep)
    monkeypatch.setattr("defiance_sdk.strategies.asyncio.sleep", fake_async_sleep)

    recorded: list[tuple[str, str, str | None, Any]] = []
    replay_polls = [0]
    root_id = "9b2f5a10-2e1c-4d3a-9e81-112233445566"

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8")) if request.content else None
        recorded.append(
            (
                request.method,
                request.url.path + (f"?{request.url.query.decode()}" if request.url.query else ""),
                request.headers.get("accept"),
                body,
            )
        )
        if request.url.path == "/api/dee/strategies/report/":
            return httpx.Response(200, text="<html>Report</html>", headers={"content-type": "text/html; charset=utf-8"})
        if request.url.path == "/api/dee/tested/":
            action = body["action"]
            if action == "save":
                return httpx.Response(200, json={"version": {"jobId": body["jobId"], "strategyId": body.get("strategyId", body["jobId"])}})
            if action == "list":
                return httpx.Response(200, json={"strategies": [], "next": None})
            if action == "read":
                return httpx.Response(200, json={"strategy": {"id": body["strategyId"], "history": []}})
            return httpx.Response(200, json={"ok": True, "id": body["strategyId"]})
        if body and body.get("action") == "create_draft":
            return httpx.Response(201, json={"strategy": {"id": "strat-1"}, "strategies": [], "marketplace": []})
        if body and body.get("action") == "strategy_replay_status":
            replay_polls[0] += 1
            if replay_polls[0] == 1:
                return httpx.Response(200, json={"status": "queued"})
            return httpx.Response(200, json={"status": "done", "version": body["version"], "jobId": JOB_UUID, "report": {}})
        if body and body.get("action") == "compare_versions":
            return httpx.Response(200, json={"left": {"version": "v1"}, "right": {"version": "v2"}, "diff": []})
        return httpx.Response(200, json={"strategies": [], "marketplace": []})

    async def async_handler(request: httpx.Request) -> httpx.Response:
        return handler(request)

    with DefianceClient(wallet_session="0xtok", transport=httpx.MockTransport(handler)) as client:
        assert client.strategies.workspace()["strategies"] == []
        client.strategies.shelf()
        assert client.strategies.create_draft("Buy SOL dips")["strategy"]["id"] == "strat-1"
        client.strategies.chat_edit(
            "strat-1",
            "Tighten stop",
            ai_provider="anthropic",
            ai_model="claude-haiku-5-5",
            cost_bps=12,
            request_replay=True,
        )
        client.strategies.run_backtest("strat-1", prompt="Run 7d", cost_bps=10)
        assert client.strategies.wait_for_replay("strat-1", "v2", timeout=10, poll=0.1)["status"] == "done"
        assert sleeps == [0.25]
        client.strategies.compare_versions("strat-1")
        client.strategies.compare_versions("strat-1", left_version="v1", right_version="v3")
        assert client.strategies.report_html("strat-1-v2") == "<html>Report</html>"
        assert client.strategies.save_tested(JOB_UUID, strategy_id=root_id, name="v2")["version"]["strategyId"] == root_id
        assert client.strategies.list_tested() == {"strategies": [], "next": None}
        client.strategies.list_tested(after=0)
        assert client.strategies.read_tested(root_id)["strategy"]["id"] == root_id
        assert client.strategies.delete_tested(root_id) == {"ok": True, "id": root_id}

        for bad_id in ("", "../bad", "bad id", "a" * 121):
            with pytest.raises(ValueError, match="report id"):
                client.strategies.report_html(bad_id)
        for bad_after in (-1, True):
            with pytest.raises(ValueError, match="non-negative integer"):
                client.strategies.list_tested(after=bad_after)  # type: ignore[arg-type]

    assert recorded[0][:2] == ("GET", "/api/dee/strategies/")
    assert recorded[1][:2] == ("GET", "/api/dee/strategies/?view=shelf")
    assert recorded[2][3] == {"action": "create_draft", "prompt": "Buy SOL dips"}
    assert recorded[3][3] == {
        "action": "chat_edit",
        "strategyId": "strat-1",
        "prompt": "Tighten stop",
        "aiProvider": "anthropic",
        "aiModel": "claude-haiku-5-5",
        "costBps": 12,
        "requestReplay": True,
    }
    assert recorded[4][3] == {"action": "run_backtest", "strategyId": "strat-1", "prompt": "Run 7d", "costBps": 10}
    assert recorded[5][3] == {"action": "strategy_replay_status", "strategyId": "strat-1", "version": "v2"}
    assert recorded[7][3] == {"action": "compare_versions", "strategyId": "strat-1"}
    assert recorded[8][3] == {"action": "compare_versions", "strategyId": "strat-1", "leftVersion": "v1", "rightVersion": "v3"}
    assert recorded[9][:3] == ("GET", "/api/dee/strategies/report/?id=strat-1-v2", "text/html")
    assert recorded[10][3] == {"action": "save", "jobId": JOB_UUID, "strategyId": root_id, "name": "v2"}
    assert recorded[11][3] == {"action": "list"}
    assert recorded[12][3] == {"action": "list", "after": 0}
    assert recorded[13][3] == {"action": "read", "strategyId": root_id}
    assert recorded[14][3] == {"action": "delete", "strategyId": root_id}

    replay_polls[0] = 0
    sleeps.clear()
    async with AsyncDefianceClient(
        wallet_session="0xtok", transport=httpx.MockTransport(async_handler)
    ) as aclient:
        assert (await aclient.strategies.create_draft("Async draft"))["strategy"]["id"] == "strat-1"
        assert (await aclient.strategies.wait_for_replay("strat-1", "v1", timeout=5, poll=1.5))["status"] == "done"
        assert sleeps == [1.5]
        assert await aclient.strategies.report_html("strat-1") == "<html>Report</html>"
        assert (await aclient.strategies.delete_tested(root_id))["ok"] is True


def test_strategies_wait_for_replay_retries_a_just_queued_replay_that_reads_as_missing() -> None:
    reads = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        reads["n"] += 1
        if reads["n"] == 1:
            return httpx.Response(404, json={})
        if reads["n"] == 2:
            return httpx.Response(200, json={"status": "queued"})
        return httpx.Response(200, json={"status": "done", "report": {"return_pct": 1}, "version": "v1", "jobId": "job"})

    with DefianceClient(wallet_session="0x" + "ab" * 32, transport=httpx.MockTransport(handler)) as client:
        done = client.strategies.wait_for_replay("draft-1", "v1", poll=0.25)
    assert done["status"] == "done"
    assert reads["n"] == 3

    with DefianceClient(
        wallet_session="0x" + "ab" * 32, transport=httpx.MockTransport(lambda request: httpx.Response(404, json={}))
    ) as client:
        with pytest.raises(DefianceApiError) as refused:
            client.strategies.wait_for_replay("draft-1", "v9", poll=0.25, timeout=0.6)
    assert refused.value.status == 404
