use chrono::{DateTime, Utc};
use serde_json::Value;
use std::fmt;
use thiserror::Error;

/// Actionable advice inferred from an HTTP refusal when the server body does not say enough.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ErrorAdvice {
    pub hint: Option<String>,
    pub retry_after_ms: Option<u64>,
}

/// Parse an HTTP `Retry-After` header (seconds or RFC 2822 / HTTP date) into milliseconds.
pub fn retry_after_ms(value: Option<&str>, now_ms: i64) -> Option<u64> {
    let text = value?.trim();
    if text.is_empty() {
        return None;
    }
    if text.bytes().all(|b| b.is_ascii_digit()) {
        return text.parse::<u64>().ok().map(|s| s.saturating_mul(1000));
    }
    if let Ok(dt) = DateTime::parse_from_rfc2822(text) {
        let diff = dt.with_timezone(&Utc).timestamp_millis() - now_ms;
        return Some(diff.max(0) as u64);
    }
    if let Ok(dt) = DateTime::parse_from_rfc3339(text) {
        let diff = dt.with_timezone(&Utc).timestamp_millis() - now_ms;
        return Some(diff.max(0) as u64);
    }
    None
}

/// True when an error payload carries no diagnostic fields (null, empty string, or `{}`).
pub fn is_empty_error_body(body: &Value) -> bool {
    match body {
        Value::Null => true,
        Value::String(s) => s.trim().is_empty(),
        Value::Object(map) => map.is_empty(),
        _ => false,
    }
}

/// Compute actionable hint and retry delay for an HTTP status, body, and `Retry-After` header.
pub fn error_advice(status: u16, body: &Value, retry_after: Option<&str>) -> ErrorAdvice {
    let now_ms = Utc::now().timestamp_millis();
    let retry_ms = retry_after_ms(retry_after, now_ms);
    let wait = match retry_ms {
        None => "about a minute".to_string(),
        Some(ms) => format!("{} seconds", ((ms as f64 / 1000.0).ceil() as u64).max(1)),
    };
    let code = body.get("code").and_then(Value::as_str);

    let hint = if status == 401 {
        if code == Some("ai_sign_in") {
            Some("The guest allowance for this Studio research feature is used up. Use a wallet session to continue.".to_string())
        } else {
            Some("This request needs a valid wallet session. It is missing, expired (sessions last 7 days) or was opened for a different origin.".to_string())
        }
    } else if status == 429 {
        if matches!(code, Some("daily_limit" | "daily_budget_exceeded")) {
            Some("The daily limit is used up; it resets at 00:00 UTC.".to_string())
        } else {
            Some(format!(
                "Rate limited. Wait {wait} before retrying, and space out further calls; guests have lower limits than a wallet session."
            ))
        }
    } else if is_empty_error_body(body) {
        if matches!(status, 502 | 503 | 504) {
            Some(format!(
                "The service was busy or the request too heavy, and it gave no reason. Retry in {wait}; for a backtest, a shorter window or fewer markets also helps."
            ))
        } else if matches!(status, 400 | 422) {
            Some("The API refused the request without a reason. For a FlowGraph, check each node type against the flow catalog and that edges join an 'out' port to an 'in' port.".to_string())
        } else {
            None
        }
    } else {
        None
    };

    ErrorAdvice {
        hint,
        retry_after_ms: retry_ms,
    }
}

/// HTTP refusal returned by Defiance Core or AI Studio, preserving status, parsed body, and `Retry-After`.
#[derive(Debug, Clone)]
pub struct DefianceApiError {
    pub status: u16,
    pub body: Value,
    pub raw_body: String,
    pub retry_after: Option<String>,
    pub retry_after_ms: Option<u64>,
    pub hint: Option<String>,
    pub code: Option<String>,
    pub reason: Option<String>,
}

impl DefianceApiError {
    pub fn new(status: u16, body: Value, retry_after: Option<String>, raw_body: String) -> Self {
        let code = body.get("code").and_then(Value::as_str).map(str::to_string);
        let reason = ["message", "error"]
            .into_iter()
            .find_map(|k| body.get(k).and_then(Value::as_str))
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        let advice = error_advice(status, &body, retry_after.as_deref());
        Self {
            status,
            body,
            raw_body,
            retry_after,
            retry_after_ms: advice.retry_after_ms,
            hint: advice.hint,
            code,
            reason,
        }
    }
}

impl fmt::Display for DefianceApiError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "Defiance request failed (HTTP {})", self.status)?;
        if let Some(reason) = &self.reason {
            let clipped: String = reason.chars().take(300).collect();
            write!(f, ": {clipped}")?;
        }
        Ok(())
    }
}

impl std::error::Error for DefianceApiError {}

/// Top-level error type for the Defiance Rust SDK.
#[derive(Debug, Error)]
pub enum DefianceError {
    #[error("{0}")]
    Api(#[from] DefianceApiError),

    #[error("Stream request failed ({status}): {body}")]
    StreamHttp {
        status: u16,
        body: String,
        retry_after: Option<String>,
    },

    #[error("Invalid input: {0}")]
    InvalidInput(String),

    #[error("Unknown Defiance operation: {0}")]
    UnknownOperation(String),

    #[error("JSON serialization error: {0}")]
    Json(#[from] serde_json::Error),

    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),

    #[cfg(feature = "client")]
    #[error("HTTP transport error: {0}")]
    Http(#[from] reqwest::Error),

    #[error("URL error: {0}")]
    Url(#[from] url::ParseError),

    #[error("Signer error: {0}")]
    Signer(String),
}

pub type Result<T> = std::result::Result<T, DefianceError>;
