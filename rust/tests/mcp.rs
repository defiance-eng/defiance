#![cfg(feature = "client")]

use defiance_ai::{ClientOptions, DefianceClient, DefianceError};
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

async fn spawn_mock_mcp() -> (String, tokio::task::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let url = format!("http://127.0.0.1:{}/mcp", addr.port());

    let handle = tokio::spawn(async move {
        for _ in 0..8 {
            let Ok((mut stream, _)) = listener.accept().await else {
                break;
            };
            let mut buf = vec![0u8; 16384];
            let n = stream.read(&mut buf).await.unwrap_or(0);
            let req = String::from_utf8_lossy(&buf[..n]).to_string();
            let (head, body) = req.split_once("\r\n\r\n").unwrap_or((&req, ""));
            let head_lower = head.to_ascii_lowercase();
            let auth = head
                .lines()
                .find(|l| l.to_ascii_lowercase().starts_with("authorization:"))
                .map(|l| l.split_once(':').unwrap().1.trim().to_string());
            let parsed: Value = serde_json::from_str(body.trim()).unwrap_or(Value::Null);
            let id = parsed.get("id").and_then(Value::as_u64).unwrap_or(1);
            let method = parsed.get("method").and_then(Value::as_str).unwrap_or("");

            let (status_line, content_type, extra_headers, resp_body) = match method {
                "tools/list" => (
                    "HTTP/1.1 200 OK",
                    "application/json",
                    "",
                    json!({
                        "jsonrpc": "2.0",
                        "id": id,
                        "result": {
                            "tools": [
                                {
                                    "name": "defiance_studio_flow_markets",
                                    "title": "List Studio Markets",
                                    "description": "List markets"
                                }
                            ]
                        }
                    })
                    .to_string(),
                ),
                "tools/call" => {
                    let tool = parsed["params"]["name"].as_str().unwrap_or("");
                    match tool {
                        "defiance_studio_flow_markets" => (
                            "HTTP/1.1 200 OK",
                            "application/json",
                            "",
                            json!({
                                "jsonrpc": "2.0",
                                "id": id,
                                "result": {
                                    "content": [{ "type": "text", "text": "[{\"asset\":\"BTC\"}]" }]
                                }
                            })
                            .to_string(),
                        ),
                        "defiance_core_account" => {
                            let has_privy = head_lower.contains("privy");
                            (
                                "HTTP/1.1 200 OK",
                                "text/event-stream",
                                "",
                                format!(
                                    "event: message\ndata: {}\n\n",
                                    json!({
                                        "jsonrpc": "2.0",
                                        "id": id,
                                        "result": {
                                            "structuredContent": {
                                                "auth": auth,
                                                "hasPrivy": has_privy
                                            },
                                            "content": [{ "type": "text", "text": "{}" }]
                                        }
                                    })
                                ),
                            )
                        }
                        "tool_error" => (
                            "HTTP/1.1 200 OK",
                            "application/json",
                            "",
                            json!({
                                "jsonrpc": "2.0",
                                "id": id,
                                "result": {
                                    "isError": true,
                                    "content": [{ "type": "text", "text": "{\"error\":\"bad arguments\"}" }]
                                }
                            })
                            .to_string(),
                        ),
                        "rpc_unauth" => (
                            "HTTP/1.1 200 OK",
                            "application/json",
                            "",
                            json!({
                                "jsonrpc": "2.0",
                                "id": id,
                                "error": { "code": -32001, "message": "Invalid Bearer token" }
                            })
                            .to_string(),
                        ),
                        _ => (
                            "HTTP/1.1 429 Too Many Requests",
                            "application/json",
                            "Retry-After: 7\r\n",
                            json!({ "error": "Rate limit exceeded" }).to_string(),
                        ),
                    }
                }
                _ => (
                    "HTTP/1.1 200 OK",
                    "application/json",
                    "",
                    json!({ "jsonrpc": "2.0", "id": id, "result": { "ok": true } }).to_string(),
                ),
            };

            let raw_resp = format!(
                "{status_line}\r\nContent-Type: {content_type}\r\n{extra_headers}Content-Length: {}\r\nConnection: close\r\n\r\n{resp_body}",
                resp_body.len()
            );
            let _ = stream.write_all(raw_resp.as_bytes()).await;
            let _ = stream.shutdown().await;
        }
    });

    (url, handle)
}

#[tokio::test]
async fn mcp_client_lists_and_calls_any_tool_over_json_and_sse() {
    let (mcp_url, server) = spawn_mock_mcp().await;
    let bearer = format!("0x{}", "ab".repeat(32));
    let client = DefianceClient::with_options(
        ClientOptions::new()
            .mcp_url(&mcp_url)
            .wallet_session(&bearer)
            .privy_access_token("privy-secret-must-not-leak"),
    )
    .unwrap();

    let tools = client.mcp().list_tools().await.unwrap();
    assert_eq!(tools.len(), 1);
    assert_eq!(tools[0].name, "defiance_studio_flow_markets");

    let markets = client
        .mcp()
        .call("defiance_studio_flow_markets", json!({}))
        .await
        .unwrap();
    assert_eq!(markets[0]["asset"], "BTC");

    // SSE response + Bearer auth propagation without Privy token leak
    let acct = client
        .mcp()
        .call("defiance_core_account", json!({}))
        .await
        .unwrap();
    assert_eq!(acct["auth"], format!("Bearer {bearer}"));
    assert_eq!(acct["hasPrivy"], false);

    // isError: true surfaces as DefianceError::Api
    let err = client
        .mcp()
        .call("tool_error", json!({}))
        .await
        .unwrap_err();
    match err {
        DefianceError::Api(api) => {
            assert_eq!(api.status, 400);
            assert_eq!(api.reason.as_deref(), Some("bad arguments"));
        }
        other => panic!("expected Api error, got {other:?}"),
    }

    // JSON-RPC -32001 maps to 401
    let unauth = client
        .mcp()
        .call("rpc_unauth", json!({}))
        .await
        .unwrap_err();
    match unauth {
        DefianceError::Api(api) => assert_eq!(api.status, 401),
        other => panic!("expected 401 Api error, got {other:?}"),
    }

    // HTTP 429 preserves Retry-After
    let limited = client
        .mcp()
        .call("rate_limited", json!({}))
        .await
        .unwrap_err();
    match limited {
        DefianceError::Api(api) => {
            assert_eq!(api.status, 429);
            assert_eq!(api.retry_after_ms, Some(7000));
        }
        other => panic!("expected 429 Api error, got {other:?}"),
    }

    // Rejects non-https non-loopback MCP URL
    let bad = DefianceClient::with_options(ClientOptions::new().mcp_url("http://example.com/mcp"));
    assert!(bad.is_err());

    server.abort();
}
