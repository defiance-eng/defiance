use crate::client::{EndpointClient, RequestOptions, StudioClient};
use crate::error::Result;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;
use uuid::Uuid;

const MARKETS_TTL: Duration = Duration::from_secs(60);
const MAX_MARKETS: usize = 40;
const INDEX_BATCH: usize = 16;
const CATALOGUE_PAGES: usize = 5;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeeMarket {
    pub kind: String,
    pub product: String,
    pub market_id: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_leverage: Option<f64>,
}

/// Fixed market Dee uses for new X posts.
pub fn dee_views_market() -> DeeMarket {
    DeeMarket {
        kind: "views".to_string(),
        product: "solo".to_string(),
        market_id: "new".to_string(),
        name: "New posts".to_string(),
        max_leverage: None,
    }
}

/// Reduce a plan's `market` object to the four fields the venue accepts (`kind`, `product`, `marketId`, `name`).
pub fn core_plan(plan: &Value) -> Value {
    let mut cloned = plan.clone();
    if let Some(obj) = cloned.as_object_mut() {
        if let Some(market) = obj.get("market").and_then(Value::as_object) {
            let trimmed = json!({
                "kind": market.get("kind").cloned().unwrap_or(Value::Null),
                "product": market.get("product").cloned().unwrap_or(Value::Null),
                "marketId": market.get("marketId").cloned().unwrap_or(Value::Null),
                "name": market.get("name").cloned().unwrap_or(Value::Null),
            });
            obj.insert("market".to_string(), trimmed);
        }
    }
    cloned
}

/// Dee autotrade agent client: venue state/runs, chat proposals, replay, and commands.
#[derive(Clone)]
pub struct DeeClient {
    core: EndpointClient,
    studio: StudioClient,
    cached_markets: Arc<Mutex<Option<(Instant, Vec<DeeMarket>)>>>,
}

impl DeeClient {
    pub(crate) fn new(core: EndpointClient, studio: StudioClient) -> Self {
        Self {
            core,
            studio,
            cached_markets: Arc::new(Mutex::new(None)),
        }
    }

    pub async fn state(&self) -> Result<Value> {
        self.core
            .request("GET", "/v1/dee", RequestOptions::new())
            .await
    }

    pub async fn runs(&self) -> Result<Value> {
        self.core
            .request("GET", "/v1/dee/runs", RequestOptions::new())
            .await
    }

    pub async fn run_trades(&self, run_id: &str) -> Result<Value> {
        self.core
            .request(
                "GET",
                "/v1/dee/runs/{id}/trades",
                RequestOptions::new().path("id", run_id),
            )
            .await
    }

    pub async fn run_events(&self, run_id: &str, after: Option<u64>) -> Result<Value> {
        let mut opts = RequestOptions::new().path("id", run_id);
        if let Some(seq) = after {
            opts = opts.query("after", seq.to_string());
        }
        self.core
            .request("GET", "/v1/dee/runs/{id}/events", opts)
            .await
    }

    pub async fn markets(&self) -> Result<Vec<DeeMarket>> {
        {
            let guard = self.cached_markets.lock().await;
            if let Some((at, list)) = guard.as_ref() {
                if at.elapsed() < MARKETS_TTL {
                    return Ok(list.clone());
                }
            }
        }

        let (board, products) = tokio::try_join!(
            self.core.request("GET", "/v1/games/mindshare/attention", RequestOptions::new()),
            self.forward_products()
        )?;

        let mut mindshare_scored: Vec<(f64, DeeMarket)> = Vec::new();
        if let Some(arr) = board.get("markets").and_then(Value::as_array) {
            for item in arr {
                if item.get("kind").and_then(Value::as_str) != Some("attention-linear-daily-v1") {
                    continue;
                }
                if item.get("buyable").and_then(Value::as_bool) != Some(true) {
                    continue;
                }
                let share = item
                    .get("share")
                    .and_then(Value::as_f64)
                    .filter(|s| s.is_finite())
                    .unwrap_or(0.0);
                let topic_name = item
                    .get("topics")
                    .and_then(Value::as_array)
                    .and_then(|t| t.first())
                    .and_then(|t| t.get("name"))
                    .and_then(Value::as_str);
                let name = item
                    .get("displayName")
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty())
                    .or_else(|| topic_name.filter(|s| !s.is_empty()))
                    .or_else(|| item.get("a").and_then(Value::as_str).filter(|s| !s.is_empty()));
                if let (Some(id), Some(name)) = (item.get("id").and_then(Value::as_str), name) {
                    mindshare_scored.push((
                        share,
                        DeeMarket {
                            kind: "mindshare".to_string(),
                            product: "attention".to_string(),
                            market_id: id.to_string(),
                            name: name.to_string(),
                            max_leverage: None,
                        },
                    ));
                }
            }
        }
        mindshare_scored.sort_by(|a, b| b.0.total_cmp(&a.0));
        let mindshare: Vec<DeeMarket> = mindshare_scored.into_iter().map(|(_, m)| m).collect();

        let mut compute = Vec::new();
        for chunk in products.chunks(INDEX_BATCH) {
            let joined = chunk.join(",");
            let quotes = self
                .core
                .request(
                    "GET",
                    "/v1/indices",
                    RequestOptions::new().query("products", joined),
                )
                .await?;
            if let Some(items) = quotes.get("items").and_then(Value::as_array) {
                for item in items {
                    if item.get("tradingEnabled").and_then(Value::as_bool) != Some(true)
                        || item.get("status").and_then(Value::as_str) != Some("ready")
                    {
                        continue;
                    }
                    let Some(product) = item.get("product").and_then(Value::as_str) else {
                        continue;
                    };
                    let Some(id) = item.get("id").and_then(Value::as_str) else {
                        continue;
                    };
                    let Some(name) = item.get("name").and_then(Value::as_str) else {
                        continue;
                    };
                    let max_leverage = item
                        .get("maxLeverage")
                        .and_then(Value::as_f64)
                        .filter(|v| v.is_finite());
                    compute.push(DeeMarket {
                        kind: "compute".to_string(),
                        product: product.to_string(),
                        market_id: id.to_string(),
                        name: name.to_string(),
                        max_leverage,
                    });
                }
            }
        }

        let mut combined = Vec::with_capacity(MAX_MARKETS);
        combined.extend(mindshare.iter().take(2).cloned());
        combined.push(dee_views_market());
        combined.extend(compute.iter().take(1).cloned());
        combined.extend(mindshare.iter().skip(2).cloned());
        combined.extend(compute.iter().skip(1).cloned());
        combined.truncate(MAX_MARKETS);

        let mut guard = self.cached_markets.lock().await;
        *guard = Some((Instant::now(), combined.clone()));
        Ok(combined)
    }

    async fn forward_products(&self) -> Result<Vec<String>> {
        let mut found = Vec::new();
        let mut seen = HashSet::new();
        let mut cursor: Option<String> = None;
        for _ in 0..CATALOGUE_PAGES {
            let mut opts = RequestOptions::new()
                .query("category", "ai")
                .query("type", "directional")
                .query("limit", "48");
            if let Some(c) = &cursor {
                opts = opts.query("cursor", c.clone());
            }
            let list = self.core.request("GET", "/v1/markets", opts).await?;
            if let Some(items) = list.get("items").and_then(Value::as_array) {
                for item in items {
                    if let Some(prod) = item.get("product").and_then(Value::as_str) {
                        if seen.insert(prod.to_string()) {
                            found.push(prod.to_string());
                        }
                    }
                }
            }
            cursor = list
                .get("nextCursor")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .map(str::to_string);
            if cursor.is_none() {
                break;
            }
        }
        Ok(found)
    }

    pub async fn chat(&self, text: &str, history: Option<Value>) -> Result<Value> {
        let state = self.state().await?;
        let markets = self.markets().await?;
        let available = state
            .get("cash")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty() && s.len() <= 18 && s.bytes().all(|b| b.is_ascii_digit()));
        let mut body = json!({
            "text": text,
            "markets": markets,
            "state": state,
        });
        if let Some(obj) = body.as_object_mut() {
            if let Some(h) = history {
                obj.insert("history".to_string(), h);
            }
            if let Some(avail) = available {
                obj.insert("available".to_string(), json!(avail));
            }
        }
        self.studio
            .request("POST", "/api/dee/chat/", RequestOptions::new().body(body))
            .await
    }

    pub async fn command(&self, mut command: Value) -> Result<Value> {
        if let Some(obj) = command.as_object_mut() {
            if !obj.contains_key("id") {
                obj.insert("id".to_string(), json!(Uuid::new_v4().to_string()));
            }
            if obj.get("kind").and_then(Value::as_str) == Some("start") {
                if let Some(plan) = obj.get("plan").cloned() {
                    obj.insert("plan".to_string(), core_plan(&plan));
                }
            }
        }
        self.core
            .request("POST", "/v1/dee/commands", RequestOptions::new().body(command))
            .await
    }

    pub async fn replay(&self, plan: &Value) -> Result<Value> {
        self.core
            .request(
                "POST",
                "/v1/dee/replay",
                RequestOptions::new().body(json!({ "plan": core_plan(plan) })),
            )
            .await
    }
}
