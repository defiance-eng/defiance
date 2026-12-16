use crate::client::{RequestOptions, StudioClient};
use crate::error::{DefianceError, Result};
use serde_json::{json, Value};
use std::time::Duration;

const REPLAY_SETTLE: Duration = Duration::from_secs(16);

fn is_safe_report_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 120
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
}

#[derive(Debug, Clone, Default)]
pub struct StrategyReplayWaitOptions {
    pub timeout: Duration,
    pub poll_interval: Duration,
}

impl StrategyReplayWaitOptions {
    pub fn standard() -> Self {
        Self {
            timeout: Duration::from_secs(120),
            poll_interval: Duration::from_millis(1500),
        }
    }
}

/// Saved-strategy workspace, versioned backtests, tested storage, and standalone HTML reports.
#[derive(Clone)]
pub struct StrategiesClient {
    studio: StudioClient,
}

impl StrategiesClient {
    pub(crate) fn new(studio: StudioClient) -> Self {
        Self { studio }
    }

    pub async fn workspace(&self) -> Result<Value> {
        self.studio
            .request("GET", "/api/dee/strategies/", RequestOptions::new())
            .await
    }

    pub async fn shelf(&self) -> Result<Value> {
        self.studio
            .request(
                "GET",
                "/api/dee/strategies/",
                RequestOptions::new().query("view", "shelf"),
            )
            .await
    }

    pub async fn create_draft(&self, prompt: &str) -> Result<Value> {
        self.studio
            .request(
                "POST",
                "/api/dee/strategies/",
                RequestOptions::new().body(json!({ "action": "create_draft", "prompt": prompt })),
            )
            .await
    }

    pub async fn chat_edit(
        &self,
        strategy_id: &str,
        prompt: &str,
        extra: Option<Value>,
    ) -> Result<Value> {
        let mut body = json!({
            "action": "chat_edit",
            "strategyId": strategy_id,
            "prompt": prompt,
        });
        if let (Some(dst), Some(src)) = (body.as_object_mut(), extra.and_then(|v| v.as_object().cloned())) {
            for (k, v) in src {
                dst.insert(k, v);
            }
        }
        self.studio
            .request("POST", "/api/dee/strategies/", RequestOptions::new().body(body))
            .await
    }

    pub async fn run_backtest(
        &self,
        strategy_id: &str,
        prompt: Option<&str>,
        cost_bps: Option<f64>,
    ) -> Result<Value> {
        let mut body = json!({
            "action": "run_backtest",
            "strategyId": strategy_id,
        });
        if let Some(obj) = body.as_object_mut() {
            if let Some(p) = prompt {
                obj.insert("prompt".to_string(), Value::String(p.to_string()));
            }
            if let Some(c) = cost_bps {
                obj.insert("costBps".to_string(), json!(c));
            }
        }
        self.studio
            .request("POST", "/api/dee/strategies/", RequestOptions::new().body(body))
            .await
    }

    pub async fn replay_status(&self, strategy_id: &str, version: &str) -> Result<Value> {
        self.studio
            .request(
                "POST",
                "/api/dee/strategies/",
                RequestOptions::new().body(json!({
                    "action": "strategy_replay_status",
                    "strategyId": strategy_id,
                    "version": version,
                })),
            )
            .await
    }

    /// Submit (if not yet queued) and poll `strategy_replay_status` until not queued.
    pub async fn wait_for_replay(
        &self,
        strategy_id: &str,
        version: &str,
        options: StrategyReplayWaitOptions,
    ) -> Result<Value> {
        let start = tokio::time::Instant::now();
        let deadline = start + options.timeout;
        let settle_by = start + REPLAY_SETTLE;
        let poll = options.poll_interval.max(Duration::from_millis(250));

        let read_once = || async {
            loop {
                match self.replay_status(strategy_id, version).await {
                    Ok(v) => return Ok(v),
                    Err(DefianceError::Api(api_err)) if api_err.status == 404 => {
                        let limit = settle_by.min(deadline);
                        if tokio::time::Instant::now() + poll > limit {
                            return Err(DefianceError::Api(api_err));
                        }
                        tokio::time::sleep(poll).await;
                    }
                    Err(e) => return Err(e),
                }
            }
        };

        let mut current = read_once().await?;
        while current.get("status").and_then(Value::as_str) == Some("queued")
            && tokio::time::Instant::now() + poll <= deadline
        {
            tokio::time::sleep(poll).await;
            current = read_once().await?;
        }
        Ok(current)
    }

    pub async fn compare_versions(
        &self,
        strategy_id: &str,
        left_version: Option<&str>,
        right_version: Option<&str>,
    ) -> Result<Value> {
        let mut body = json!({ "action": "compare_versions", "strategyId": strategy_id });
        if let Some(obj) = body.as_object_mut() {
            if let Some(l) = left_version {
                obj.insert("leftVersion".to_string(), json!(l));
            }
            if let Some(r) = right_version {
                obj.insert("rightVersion".to_string(), json!(r));
            }
        }
        self.studio
            .request("POST", "/api/dee/strategies/", RequestOptions::new().body(body))
            .await
    }

    pub async fn report_html(&self, id: &str) -> Result<String> {
        if !is_safe_report_id(id) {
            return Err(DefianceError::InvalidInput(
                "Invalid strategy report id: expected 1..120 characters from [A-Za-z0-9._-]"
                    .to_string(),
            ));
        }
        let val = self
            .studio
            .request(
                "GET",
                "/api/dee/strategies/report/",
                RequestOptions::new().query("id", id).accept("text/html"),
            )
            .await?;
        match val {
            Value::String(s) => Ok(s),
            other => Ok(other.to_string()),
        }
    }

    pub async fn save_tested(
        &self,
        job_id: &str,
        strategy_id: Option<&str>,
        name: Option<&str>,
    ) -> Result<Value> {
        let mut body = json!({ "action": "save", "jobId": job_id });
        if let Some(obj) = body.as_object_mut() {
            if let Some(sid) = strategy_id {
                obj.insert("strategyId".to_string(), json!(sid));
            }
            if let Some(n) = name {
                obj.insert("name".to_string(), json!(n));
            }
        }
        self.studio
            .request("POST", "/api/dee/tested/", RequestOptions::new().body(body))
            .await
    }

    pub async fn list_tested(&self, after: Option<u64>) -> Result<Value> {
        let mut body = json!({ "action": "list" });
        if let (Some(obj), Some(a)) = (body.as_object_mut(), after) {
            obj.insert("after".to_string(), json!(a));
        }
        self.studio
            .request("POST", "/api/dee/tested/", RequestOptions::new().body(body))
            .await
    }

    pub async fn read_tested(&self, strategy_id: &str) -> Result<Value> {
        self.studio
            .request(
                "POST",
                "/api/dee/tested/",
                RequestOptions::new().body(json!({ "action": "read", "strategyId": strategy_id })),
            )
            .await
    }

    pub async fn delete_tested(&self, strategy_id: &str) -> Result<Value> {
        self.studio
            .request(
                "POST",
                "/api/dee/tested/",
                RequestOptions::new()
                    .body(json!({ "action": "delete", "strategyId": strategy_id })),
            )
            .await
    }
}
