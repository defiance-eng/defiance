use serde_json::Value;

/// Parsed Server-Sent Event frame.
#[derive(Debug, Clone, PartialEq)]
pub struct SseEvent {
    pub event: String,
    pub id: Option<String>,
    pub retry: Option<u64>,
    pub raw_data: String,
    pub data: Value,
}

/// Chunk-safe incremental SSE parser handling CR, LF, and split CRLF boundaries.
#[derive(Debug, Default)]
pub struct SseParser {
    buffer: String,
    pending_cr: bool,
    event_name: Option<String>,
    event_id: Option<String>,
    retry: Option<u64>,
    data_lines: Vec<String>,
    parse_json: bool,
}

impl SseParser {
    pub fn new(parse_json: bool) -> Self {
        Self {
            parse_json,
            ..Self::default()
        }
    }

    fn flush(&mut self) -> Option<SseEvent> {
        if self.data_lines.is_empty() {
            self.event_name = None;
            return None;
        }
        let raw_data = self.data_lines.join("\n");
        let data = if self.parse_json {
            serde_json::from_str(&raw_data).unwrap_or_else(|_| Value::String(raw_data.clone()))
        } else {
            Value::String(raw_data.clone())
        };
        let evt = SseEvent {
            event: self
                .event_name
                .take()
                .unwrap_or_else(|| "message".to_string()),
            id: self.event_id.clone(),
            retry: self.retry,
            raw_data,
            data,
        };
        self.data_lines.clear();
        Some(evt)
    }

    fn process_line(&mut self, line: &str) -> Option<SseEvent> {
        if line.is_empty() {
            return self.flush();
        }
        if line.starts_with(':') {
            return None;
        }
        let (field, raw_val) = match line.split_once(':') {
            Some((f, v)) => (f, v),
            None => (line, ""),
        };
        let val = raw_val.strip_prefix(' ').unwrap_or(raw_val);
        match field {
            "event" => {
                self.event_name = if val.is_empty() {
                    Some("message".to_string())
                } else {
                    Some(val.to_string())
                };
            }
            "data" => self.data_lines.push(val.to_string()),
            "id" if !val.contains('\0') => self.event_id = Some(val.to_string()),
            "retry" if !val.is_empty() && val.bytes().all(|b| b.is_ascii_digit()) => {
                if let Ok(ms) = val.parse::<u64>() {
                    self.retry = Some(ms);
                }
            }
            _ => {}
        }
        None
    }

    /// Feed a UTF-8 text chunk and collect all completed SSE events (delimited by blank lines).
    pub fn push_str(&mut self, chunk: &str) -> Vec<SseEvent> {
        let mut out = Vec::new();
        let mut text = chunk;
        if self.pending_cr {
            self.pending_cr = false;
            if let Some(stripped) = text.strip_prefix('\n') {
                text = stripped;
            }
        }
        let bytes = text.as_bytes();
        let mut start = 0;
        let mut i = 0;
        while i < bytes.len() {
            let b = bytes[i];
            if b == b'\n' || b == b'\r' {
                let mut line = std::mem::take(&mut self.buffer);
                line.push_str(&text[start..i]);
                if let Some(evt) = self.process_line(&line) {
                    out.push(evt);
                }
                if b == b'\r' {
                    if i + 1 < bytes.len() {
                        if bytes[i + 1] == b'\n' {
                            i += 1;
                        }
                    } else {
                        self.pending_cr = true;
                    }
                }
                start = i + 1;
            }
            i += 1;
        }
        if start < bytes.len() {
            self.buffer.push_str(&text[start..]);
        }
        out
    }
}

/// Parse a complete SSE payload string into frames.
pub fn parse_sse_text(payload: &str, parse_json: bool) -> Vec<SseEvent> {
    let mut parser = SseParser::new(parse_json);
    parser.push_str(payload)
}

#[cfg(feature = "client")]
pub mod live {
    use super::{SseEvent, SseParser};
    use crate::client::{ClientOptions, DefianceClient, RequestOptions};
    use crate::error::{DefianceError, Result};
    use futures_util::StreamExt;
    use serde_json::Value;

    /// Collect SSE events from Core `GET /v1/account/stream` via a callback until stream ends or callback returns `false`.
    pub async fn stream_account<F>(
        options: ClientOptions,
        vault: Option<bool>,
        portfolio: Option<bool>,
        mut on_event: F,
    ) -> Result<()>
    where
        F: FnMut(SseEvent) -> bool,
    {
        let client = DefianceClient::with_options(options)?;
        let mut req = RequestOptions::new().accept("text/event-stream");
        if let Some(v) = vault {
            req = req.query("vault", if v { "true" } else { "false" });
        }
        if let Some(p) = portfolio {
            req = req.query("portfolio", if p { "true" } else { "false" });
        }
        let resp = map_stream_err(client.core().request_raw("GET", "/v1/account/stream", req).await)?;
        consume_sse_response(resp, &mut on_event).await
    }

    /// Collect SSE events from Core `GET /v1/dee/stream` via a callback until stream ends or callback returns `false`.
    pub async fn stream_dee<F>(options: ClientOptions, mut on_event: F) -> Result<()>
    where
        F: FnMut(SseEvent) -> bool,
    {
        let client = DefianceClient::with_options(options)?;
        let resp = map_stream_err(
            client
                .core()
                .request_raw(
                    "GET",
                    "/v1/dee/stream",
                    RequestOptions::new().accept("text/event-stream"),
                )
                .await,
        )?;
        consume_sse_response(resp, &mut on_event).await
    }

    /// Output of `stream_studio_chat`: either SSE events streamed live or a buffered `{ jobId }` JSON payload.
    #[derive(Debug, Clone)]
    pub enum StudioChatResult {
        Streamed(Vec<SseEvent>),
        JsonJob { status: u16, data: Value },
    }

    /// Call `POST /api/dee/studio-chat/?stream=1` and handle both SSE streams and buffered JSON job responses.
    pub async fn stream_studio_chat<F>(
        client: &DefianceClient,
        body: Value,
        mut on_event: F,
    ) -> Result<StudioChatResult>
    where
        F: FnMut(&SseEvent) -> bool,
    {
        let resp = map_stream_err(
            client
                .studio()
                .request_raw(
                    "POST",
                    "/api/dee/studio-chat/",
                    RequestOptions::new()
                        .query("stream", "1")
                        .accept("text/event-stream, application/json")
                        .body(body),
                )
                .await,
        )?;
        let status = resp.status().as_u16();
        let media = resp
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .map(|s| s.split(';').next().unwrap_or("").trim().to_ascii_lowercase())
            .unwrap_or_default();
        if media == "text/event-stream" {
            let mut events = Vec::new();
            consume_sse_response(resp, &mut |evt| {
                let keep = on_event(&evt);
                events.push(evt);
                keep
            })
            .await?;
            Ok(StudioChatResult::Streamed(events))
        } else {
            let text = resp.text().await?;
            let data: Value = serde_json::from_str(&text).unwrap_or(Value::String(text));
            Ok(StudioChatResult::JsonJob { status, data })
        }
    }

    fn map_stream_err<T>(res: Result<T>) -> Result<T> {
        match res {
            Ok(v) => Ok(v),
            Err(DefianceError::Api(api)) => Err(DefianceError::StreamHttp {
                status: api.status,
                body: api.raw_body,
                retry_after: api.retry_after,
            }),
            Err(e) => Err(e),
        }
    }

    async fn consume_sse_response<F>(resp: reqwest::Response, on_event: &mut F) -> Result<()>
    where
        F: FnMut(SseEvent) -> bool,
    {
        let mut parser = SseParser::new(true);
        let mut stream = resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            let bytes = chunk?;
            let text = String::from_utf8_lossy(&bytes);
            for evt in parser.push_str(&text) {
                if !on_event(evt) {
                    return Ok(());
                }
            }
        }
        Ok(())
    }
}
