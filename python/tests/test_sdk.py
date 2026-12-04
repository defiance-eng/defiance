"""Comprehensive offline unit & protocol tests for defiance-sdk (Python)."""
from __future__ import annotations

import asyncio
from decimal import Decimal
import json
import time
from typing import Any

from eth_account import Account
from eth_account.messages import _hash_eip191_message, encode_defunct, encode_typed_data
import httpx
import pytest

from defiance_sdk import (
    CUSTOM_MODEL_ALLOWED_FUNCTIONS,
    CUSTOM_MODEL_FORMULA_VARS,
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
    assert len(ROUTES["studio"]) == 35
    assert ROUTES["core"]["GET /v1/markets"] == {"credential": None, "origin": False}
    assert ROUTES["core"]["POST /v1/probabilities"] == {"credential": None, "origin": False}
    assert ROUTES["core"]["GET /v1/account"] == {"credential": "walletSession", "origin": True}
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


def test_sse_split_crlf_eof_and_studio_chat_discrimination() -> None:
    chunks = [
        b": heartbeat\r",
        b"\nevent: snapshot\r",
        b'\ndata: {"type":"snapshot","data":{"blockNumber":123}}\r\n\r',
        b'\ndata: {"tail":true}',
    ]
    events = list(iter_sse_bytes(chunks))
    assert len(events) == 2
    assert events[0].event == "snapshot"
    assert events[0].json() == {"type": "snapshot", "data": {"blockNumber": 123}}
    assert events[1].event == "message"
    assert events[1].json() == {"tail": True}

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
    assert len(FLOW_CATALOG_NODES) == 37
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
    assert len(graph["nodes"]) == 3
    assert validate_flow_graph(graph) == []

    # Rejects self-loop
    bad_graph = {
        "id": "bad",
        "name": "Bad",
        "nodes": [{"id": "n1", "type": "data-eth-candles", "params": {}}],
        "edges": [{"id": "e1", "from": "n1", "to": "n1"}],
    }
    assert any("self-loop" in err for err in validate_flow_graph(bad_graph))
