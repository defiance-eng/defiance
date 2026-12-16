#![cfg(feature = "client")]

use defiance_ai::{
    check_live_action, core_plan, error_advice, format_usdc_units, is_stored_template_report,
    live_action_body, parse_sse_text, parse_usdc_units, validate_flow_graph, without_template_id,
    ClientOptions, DefianceClient, DefianceError, FlowBuilder, LiveActionParams, RequestOptions,
    RunBacktestOptions, SseParser, HYPEREVM_CHAIN_ID, HYPEREVM_DEPLOYMENT,
};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

#[test]
fn usdc_math_and_live_action_checks() {
    assert_eq!(parse_usdc_units("12.50").unwrap(), "12500000");
    assert_eq!(parse_usdc_units("0.000001").unwrap(), "1");
    assert!(parse_usdc_units("0.0000001").is_err());
    assert!(parse_usdc_units("-5").is_err());
    assert_eq!(format_usdc_units("12500000", false).unwrap(), "12.500000");
    assert_eq!(format_usdc_units("12500000", true).unwrap(), "12.5");
    assert_eq!(HYPEREVM_CHAIN_ID, 999);
    assert!(HYPEREVM_DEPLOYMENT.house.starts_with("0x"));

    let bad = LiveActionParams::ClosePosition {
        venue: "hyperliquid".to_string(),
        instrument: "BTC".to_string(),
        side: "buy".to_string(),
        notional_usd: 100.0,
        close_fraction: Some(0.05),
    };
    let problems = check_live_action(&bad);
    assert_eq!(problems.len(), 2);
    assert!(live_action_body(&bad).is_err());

    let good = LiveActionParams::RouteAgentCapital {
        venue: "lighter".to_string(),
        amount_units: parse_usdc_units("25").unwrap(),
    };
    assert!(check_live_action(&good).is_empty());
    assert!(live_action_body(&good).is_ok());
}

#[test]
fn flow_builder_validation_and_template_stripping() {
    let mut flow = FlowBuilder::new("flow-btc-ridge", "BTC Trend Forecast")
        .market("btc", true)
        .node("n-data", "data-btc-candles", [("asset", "BTC"), ("interval", "1h")])
        .node("n-strat", "strat-signal", [("indicator", "return")])
        .node("n-act", "act-buy", [("side", "buy")])
        .connect("n-data", "n-strat")
        .connect("n-strat", "n-act")
        .build()
        .unwrap();

    assert!(validate_flow_graph(&flow, true).is_empty());
    flow.template_id = Some("cs-vol-mom-ls-v1".to_string());
    assert!(is_stored_template_report(
        &flow,
        &json!({ "engine_version": "cs-vol-mom-ls-v1" })
    ));
    let stripped = without_template_id(&flow);
    assert!(stripped.template_id.is_none());
    assert!(!is_stored_template_report(
        &stripped,
        &json!({ "engine_version": "cs-vol-mom-ls-v1" })
    ));
}

#[test]
fn sse_parser_handles_split_crlf_and_comments() {
    let mut parser = SseParser::new(true);
    assert!(parser.push_str(": heartbeat\r\nevent: delta\r").is_empty());
    let evts = parser.push_str("\ndata: {\"n\":1}\r\n\r\ndata: hello\n\n");
    assert_eq!(evts.len(), 2);
    assert_eq!(evts[0].event, "delta");
    assert_eq!(evts[0].data, json!({ "n": 1 }));
    assert_eq!(evts[1].event, "message");
    assert_eq!(evts[1].data, Value::String("hello".to_string()));

    let single = parse_sse_text("id: 42\nretry: 1500\ndata: {\"ok\":true}\n\n", true);
    assert_eq!(single.len(), 1);
    assert_eq!(single[0].id.as_deref(), Some("42"));
    assert_eq!(single[0].retry, Some(1500));
}

#[test]
fn error_advice_and_core_plan() {
    let adv = error_advice(429, &json!({}), Some("15"));
    assert_eq!(adv.retry_after_ms, Some(15_000));
    assert!(adv.hint.unwrap().contains("15 seconds"));

    let plan = json!({
        "side": "long",
        "market": { "kind": "compute", "product": "ai", "marketId": "m1", "name": "AI", "maxLeverage": 5 }
    });
    let trimmed = core_plan(&plan);
    assert!(trimmed["market"].get("maxLeverage").is_none());
    assert_eq!(trimmed["market"]["marketId"], "m1");
}

async fn start_mock_server(
    handler: impl Fn(String, String) -> (u16, Vec<(String, String)>, String) + Send + Sync + 'static,
) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let handler = Arc::new(handler);
    tokio::spawn(async move {
        loop {
            let Ok((mut sock, _)) = listener.accept().await else {
                break;
            };
            let h = Arc::clone(&handler);
            tokio::spawn(async move {
                let mut buf = vec![0u8; 16_384];
                let n = sock.read(&mut buf).await.unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]).to_string();
                let first = req.lines().next().unwrap_or("");
                let mut parts = first.split_whitespace();
                let method = parts.next().unwrap_or("GET").to_string();
                let path = parts.next().unwrap_or("/").to_string();
                let (status, headers, body) = h(format!("{method} {path}"), req);
                let mut resp = format!(
                    "HTTP/1.1 {status} OK\r\nContent-Length: {}\r\nConnection: close\r\n",
                    body.len()
                );
                for (k, v) in headers {
                    resp.push_str(&format!("{k}: {v}\r\n"));
                }
                resp.push_str("\r\n");
                resp.push_str(&body);
                let _ = sock.write_all(resp.as_bytes()).await;
            });
        }
    });
    format!("http://{addr}")
}

#[tokio::test]
async fn client_enforces_routes_credentials_and_polls_backtests() {
    let calls = Arc::new(Mutex::new(0usize));
    let calls_ref = Arc::clone(&calls);
    let url = start_mock_server(move |req_line, raw| {
        if req_line == "GET /v1/markets?limit=2" {
            assert!(
                !raw.to_ascii_lowercase().contains("authorization:"),
                "public route must never receive Authorization header"
            );
            return (
                200,
                vec![("Content-Type".into(), "application/json".into())],
                r#"{"items":[{"id":"m1","name":"BTC"}]}"#.into(),
            );
        }
        if req_line == "POST /api/dee/backtest/" {
            let mut c = calls_ref.lock().unwrap();
            *c += 1;
            let count = *c;
            if count == 1 {
                return (
                    200,
                    vec![
                        ("Content-Type".into(), "application/json".into()),
                        (
                            "Set-Cookie".into(),
                            "dee_replay_guest=abc123; Path=/; HttpOnly".into(),
                        ),
                    ],
                    r#"{"id":"j1","status":"queued"}"#.into(),
                );
            }
            assert!(
                raw.contains("dee_replay_guest=abc123"),
                "guest poll must reuse cookie"
            );
            return (
                200,
                vec![("Content-Type".into(), "application/json".into())],
                r#"{"id":"j1","status":"done","result":{"report":{"return_pct":42.5}}}"#.into(),
            );
        }
        (
            404,
            vec![("Content-Type".into(), "application/json".into())],
            r#"{"error":"not found"}"#.into(),
        )
    })
    .await;

    let client = DefianceClient::with_options(
        ClientOptions::new()
            .core_url(&url)
            .studio_url(&url)
            .wallet_session("secret-token"),
    )
    .unwrap();

    // Unknown route rejected locally before hitting network
    let err = client
        .core()
        .request("GET", "/v1/evil", RequestOptions::new())
        .await
        .unwrap_err();
    assert!(matches!(err, DefianceError::UnknownOperation(_)));

    // Public route sends no Authorization header
    let markets = client.markets().list(&[("limit", "2")]).await.unwrap();
    assert_eq!(markets["items"][0]["id"], "m1");

    // Guest client polls run_backtest with cookie persistence
    let guest = DefianceClient::with_options(
        ClientOptions::new().core_url(&url).studio_url(&url),
    )
    .unwrap();
    let job = guest
        .studio()
        .run_backtest(
            json!({ "id": "j1", "prompt": "Buy ETH on 5% dip" }),
            RunBacktestOptions {
                timeout: Duration::from_secs(5),
                poll_interval: Duration::from_millis(250),
            },
        )
        .await
        .unwrap();
    assert_eq!(job["status"], "done");
    assert_eq!(job["result"]["report"]["return_pct"], 42.5);
}
