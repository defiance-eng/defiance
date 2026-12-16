//! Streamable HTTP JSON-RPC 2.0 client for Defiance MCP (`https://mcp.defiance.so/mcp`).
//!
//! Calls any registered MCP tool (existing or future) using the client's wallet session when set.

use crate::client::Transport;
use crate::error::{DefianceApiError, DefianceError, Result};
use crate::routes::Credential;
use crate::streams::parse_sse_text;
use reqwest::header::{HeaderMap, HeaderValue, ACCEPT, AUTHORIZATION, CONTENT_TYPE};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use url::Url;

pub const MCP_URL: &str = "https://mcp.defiance.so/mcp";

pub(crate) fn validate_mcp_url(raw: &str) -> Result<Url> {
    let parsed = Url::parse(raw)?;
    let host = parsed.host_str().unwrap_or("");
    let is_local = matches!(host, "localhost" | "127.0.0.1" | "[::1]" | "::1");
    let scheme_ok = parsed.scheme() == "https" || (parsed.scheme() == "http" && is_local);
    if !scheme_ok
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.query().is_some()
        || parsed.fragment().is_some()
    {
        return Err(DefianceError::InvalidInput(
            "Expected an HTTPS MCP URL, or a loopback HTTP URL".to_string(),
        ));
    }
    Ok(parsed)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpTool {
    pub name: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub input_schema: Option<Value>,
    #[serde(default)]
    pub annotations: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpContentBlock {
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub text: Option<String>,
    #[serde(flatten)]
    pub extra: serde_json::Map<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpCallResult {
    pub content: Vec<McpContentBlock>,
    #[serde(default)]
    pub structured_content: Option<Value>,
    #[serde(default)]
    pub is_error: bool,
    pub text: String,
    pub data: Option<Value>,
}

fn map_rpc_error_status(code: i64, message: &str) -> u16 {
    match code {
        -32001 => 401,
        -32601 => 404,
        -32000 if message.to_ascii_lowercase().contains("rate limit") => 429,
        _ => 400,
    }
}

fn extract_rpc_envelope(content_type: &str, raw: &str, expected_id: u64) -> Result<Value> {
    if content_type.to_ascii_lowercase().contains("text/event-stream") {
        let events = parse_sse_text(raw, true);
        let mut fallback: Option<Value> = None;
        for ev in events {
            let val = match ev.data {
                Value::Object(_) => ev.data,
                Value::String(s) => match serde_json::from_str::<Value>(s.trim()) {
                    Ok(v) => v,
                    Err(_) => continue,
                },
                _ => continue,
            };
            if val.get("id").and_then(Value::as_u64) == Some(expected_id)
                && (val.get("result").is_some() || val.get("error").is_some())
            {
                return Ok(val);
            }
            if val.get("result").is_some() || val.get("error").is_some() {
                fallback = Some(val);
            }
        }
        return fallback.ok_or_else(|| {
            DefianceError::InvalidInput("MCP stream ended without a JSON-RPC response".to_string())
        });
    }
    serde_json::from_str::<Value>(raw).map_err(DefianceError::Json)
}

#[derive(Clone)]
pub struct McpClient {
    transport: Arc<Transport>,
    endpoint: Url,
    next_id: Arc<AtomicU64>,
}

impl McpClient {
    pub(crate) fn new(transport: Arc<Transport>, endpoint: Url) -> Self {
        Self {
            transport,
            endpoint,
            next_id: Arc::new(AtomicU64::new(1)),
        }
    }

    pub fn endpoint(&self) -> &str {
        self.endpoint.as_str()
    }

    /// Execute any raw MCP JSON-RPC 2.0 method (`tools/list`, `tools/call`, `initialize`, etc.).
    pub async fn rpc(&self, method: &str, params: Value) -> Result<Value> {
        let method = method.trim();
        if method.is_empty() {
            return Err(DefianceError::InvalidInput(
                "MCP JSON-RPC method must not be empty".to_string(),
            ));
        }
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let payload = json!({
            "jsonrpc": "2.0",
            "id": id,
            "method": method,
            "params": params,
        });
        let body_bytes = serde_json::to_vec(&payload)?;

        let mut headers = HeaderMap::new();
        headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
        headers.insert(
            ACCEPT,
            HeaderValue::from_static("application/json, text/event-stream"),
        );
        if let Some(tok) = self
            .transport
            .resolve_credential(Credential::WalletSession)
            .await?
        {
            let bearer = format!("Bearer {tok}");
            headers.insert(
                AUTHORIZATION,
                HeaderValue::from_str(&bearer).map_err(|e| {
                    DefianceError::InvalidInput(format!("Invalid Authorization token: {e}"))
                })?,
            );
        }

        let resp = self
            .transport
            .post_external(self.endpoint.clone(), headers, body_bytes)
            .await?;
        let status = resp.status().as_u16();
        let retry_after = resp
            .headers()
            .get("retry-after")
            .and_then(|v| v.to_str().ok())
            .map(str::to_string);
        let content_type = resp
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_string();
        let raw = resp.text().await.unwrap_or_default();

        if !(200..300).contains(&status) {
            let detail = if raw.is_empty() {
                Value::Null
            } else {
                serde_json::from_str::<Value>(&raw).unwrap_or_else(|_| Value::String(raw.clone()))
            };
            return Err(DefianceError::Api(DefianceApiError::new(
                status,
                detail,
                retry_after,
                raw,
            )));
        }

        let envelope = extract_rpc_envelope(&content_type, &raw, id)?;
        if let Some(err_obj) = envelope.get("error") {
            let code = err_obj.get("code").and_then(Value::as_i64).unwrap_or(-32000);
            let message = err_obj
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("MCP request failed");
            let mapped_status = map_rpc_error_status(code, message);
            return Err(DefianceError::Api(DefianceApiError::new(
                mapped_status,
                err_obj.clone(),
                retry_after,
                raw,
            )));
        }
        Ok(envelope.get("result").cloned().unwrap_or(Value::Null))
    }

    /// List all tools exposed by the MCP server.
    pub async fn list_tools(&self) -> Result<Vec<McpTool>> {
        let result = self.rpc("tools/list", json!({})).await?;
        let tools_val = result.get("tools").cloned().unwrap_or_else(|| json!([]));
        serde_json::from_value::<Vec<McpTool>>(tools_val).map_err(DefianceError::Json)
    }

    /// Call any MCP tool by name and return the full content envelope, decoded text, and parsed JSON.
    pub async fn call_raw(&self, name: &str, arguments: Value) -> Result<McpCallResult> {
        let tool_name = name.trim();
        if tool_name.is_empty() {
            return Err(DefianceError::InvalidInput(
                "MCP tool name must not be empty".to_string(),
            ));
        }
        let args = if arguments.is_null() {
            json!({})
        } else {
            arguments
        };
        let result = self
            .rpc(
                "tools/call",
                json!({
                    "name": tool_name,
                    "arguments": args,
                }),
            )
            .await?;

        let content: Vec<McpContentBlock> = result
            .get("content")
            .cloned()
            .map(serde_json::from_value)
            .transpose()?
            .unwrap_or_default();
        let structured_content = result.get("structuredContent").cloned();
        let is_error = result
            .get("isError")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let text = content
            .iter()
            .filter_map(|c| {
                if c.kind == "text" {
                    c.text.as_deref()
                } else {
                    None
                }
            })
            .collect::<Vec<_>>()
            .join("\n");
        let data = structured_content.clone().or_else(|| {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                None
            } else {
                serde_json::from_str::<Value>(trimmed).ok()
            }
        });
        Ok(McpCallResult {
            content,
            structured_content,
            is_error,
            text,
            data,
        })
    }

    /// Call any MCP tool by name and return its unwrapped JSON value (or string if plain text).
    /// Returns `Err(DefianceError::Api(_))` if the MCP tool sets `isError: true`.
    pub async fn call(&self, name: &str, arguments: Value) -> Result<Value> {
        let raw = self.call_raw(name, arguments).await?;
        if raw.is_error {
            let body = raw
                .data
                .unwrap_or_else(|| json!({ "error": if raw.text.is_empty() { "MCP tool returned an error" } else { raw.text.as_str() } }));
            return Err(DefianceError::Api(DefianceApiError::new(
                400, body, None, raw.text,
            )));
        }
        if let Some(data) = raw.data {
            return Ok(data);
        }
        Ok(Value::String(raw.text))
    }
}
