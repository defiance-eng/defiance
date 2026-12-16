use crate::error::{DefianceError, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FlowFamily {
    Data,
    Model,
    Indicator,
    Condition,
    Risk,
    Action,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum FlowParam {
    String(String),
    Integer(i64),
    Float(f64),
    Bool(bool),
}

impl From<&str> for FlowParam {
    fn from(s: &str) -> Self {
        Self::String(s.to_string())
    }
}
impl From<String> for FlowParam {
    fn from(s: String) -> Self {
        Self::String(s)
    }
}
impl From<i64> for FlowParam {
    fn from(v: i64) -> Self {
        Self::Integer(v)
    }
}
impl From<i32> for FlowParam {
    fn from(v: i32) -> Self {
        Self::Integer(v as i64)
    }
}
impl From<f64> for FlowParam {
    fn from(v: f64) -> Self {
        Self::Float(v)
    }
}
impl From<bool> for FlowParam {
    fn from(v: bool) -> Self {
        Self::Bool(v)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FlowNode {
    pub id: String,
    #[serde(rename = "type")]
    pub node_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    pub x: f64,
    pub y: f64,
    pub params: BTreeMap<String, FlowParam>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlowEdge {
    pub id: String,
    pub from: String,
    pub from_port: String,
    pub to: String,
    pub to_port: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlowMarketRole {
    pub asset: String,
    pub can_trade: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FlowReference {
    pub id: String,
    pub kind: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlowGraph {
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub research_study: Option<String>,
    pub name: String,
    pub version: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub template_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub home_market: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub markets: Option<Vec<FlowMarketRole>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub references: Option<Vec<FlowReference>>,
    pub nodes: Vec<FlowNode>,
    pub edges: Vec<FlowEdge>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FlowCatalogDescriptor {
    pub node_type: &'static str,
    pub family: FlowFamily,
    pub title: &'static str,
    pub subtitle: &'static str,
}

/// All 39 catalog node types supported by Defiance AI Studio FlowGraph execution.
pub const FLOW_CATALOG_NODES: &[FlowCatalogDescriptor] = &[
    FlowCatalogDescriptor { node_type: "data-eth-candles", family: FlowFamily::Data, title: "ETH Candles", subtitle: "Binance ETH-USDT spot OHLCV" },
    FlowCatalogDescriptor { node_type: "data-btc-candles", family: FlowFamily::Data, title: "BTC Candles", subtitle: "Binance BTC-USDT 6y OHLCV" },
    FlowCatalogDescriptor { node_type: "data-sol-candles", family: FlowFamily::Data, title: "SOL Candles", subtitle: "Binance SOL-USDT spot OHLCV" },
    FlowCatalogDescriptor { node_type: "data-market-candles", family: FlowFamily::Data, title: "Market Candles", subtitle: "General Studio candle asset OHLCV" },
    FlowCatalogDescriptor { node_type: "data-btc-cvd", family: FlowFamily::Data, title: "BTC Futures CVD + OI", subtitle: "Orderflow delta & open interest" },
    FlowCatalogDescriptor { node_type: "data-btc-book", family: FlowFamily::Data, title: "BTC L2 Order Book", subtitle: "Top-20 depth, spread & L5 OFI" },
    FlowCatalogDescriptor { node_type: "data-eth-funding", family: FlowFamily::Data, title: "Perp Funding Rate", subtitle: "Historic perpetual funding & carry" },
    FlowCatalogDescriptor { node_type: "data-flow-feed", family: FlowFamily::Data, title: "Flows", subtitle: "Stablecoin mints, exchange net flows, Coinbase spot flow, OI & liquidations" },
    FlowCatalogDescriptor { node_type: "data-macro-us10y", family: FlowFamily::Data, title: "US10Y Yield Close", subtitle: "16:00 ET Treasury close -> next UTC" },
    FlowCatalogDescriptor { node_type: "data-polymarket", family: FlowFamily::Data, title: "Polymarket CLOB", subtitle: "Live Gamma + CLOB binary YES/NO tape & 2-sided MM" },
    FlowCatalogDescriptor { node_type: "data-defiance-mindshare", family: FlowFamily::Data, title: "Defiance Mindshare", subtitle: "818-account CT, Tech/AI & PM attention share" },
    FlowCatalogDescriptor { node_type: "data-custom-series", family: FlowFamily::Data, title: "Custom Series", subtitle: "Derived ratios, spreads & custom indexes" },
    FlowCatalogDescriptor { node_type: "data-x-posts", family: FlowFamily::Data, title: "CT Social Data", subtitle: "Collected X texts, viral velocity, sentiment & ticker calls" },
    FlowCatalogDescriptor { node_type: "data-memecoin-callouts", family: FlowFamily::Data, title: "Memecoin Callouts", subtitle: "Copy or fade Fomo, Pump.fun wallets & X callers" },
    FlowCatalogDescriptor { node_type: "data-google-trends", family: FlowFamily::Data, title: "Google Trends", subtitle: "Topic search interest (0-100) & breakout spikes" },
    FlowCatalogDescriptor { node_type: "data-solana-launches", family: FlowFamily::Data, title: "Solana Launches", subtitle: "14d Solana launchpad universe with bundle/dev/insider telemetry" },
    FlowCatalogDescriptor { node_type: "data-meteora-dlmm", family: FlowFamily::Data, title: "Meteora LP Pools", subtitle: "DLMM and DAMM v2 pool prices, LP fees and liquidity" },
    FlowCatalogDescriptor { node_type: "data-merge", family: FlowFamily::Data, title: "Merge Data", subtitle: "Causally join candles, funding & alt streams" },
    FlowCatalogDescriptor { node_type: "model-as-quoter", family: FlowFamily::Model, title: "Quoting & MM Model", subtitle: "Avellaneda-Stoikov, GLFT, FV2 Microprice, Toxicity-Guarded" },
    FlowCatalogDescriptor { node_type: "model-regression", family: FlowFamily::Model, title: "Statistical & Quant ML", subtitle: "Ridge, OLS, Logistic, EMOS, Kalman, GARCH, Hawkes, OU, Kelly" },
    FlowCatalogDescriptor { node_type: "model-ai-custom", family: FlowFamily::Model, title: "AI & Custom Formula Model", subtitle: "AI Prompt Scorer, Custom Formula, Calibrator, Regime Classifier" },
    FlowCatalogDescriptor { node_type: "strat-signal", family: FlowFamily::Indicator, title: "Strategy", subtitle: "Dynamic rule combining merged feeds & position state" },
    FlowCatalogDescriptor { node_type: "ind-sma", family: FlowFamily::Indicator, title: "Moving Average (SMA)", subtitle: "Rolling close mean window" },
    FlowCatalogDescriptor { node_type: "ind-return", family: FlowFamily::Indicator, title: "Daily Return / Dip", subtitle: "Close-to-close % move" },
    FlowCatalogDescriptor { node_type: "ind-cvd-delta", family: FlowFamily::Indicator, title: "CVD Flow Delta", subtitle: "Net aggressive buy - sell volume" },
    FlowCatalogDescriptor { node_type: "ind-book-imb", family: FlowFamily::Indicator, title: "L5 Book Imbalance", subtitle: "Top-5 bid/ask size ratio & spread" },
    FlowCatalogDescriptor { node_type: "cond-threshold", family: FlowFamily::Condition, title: "Threshold Trigger", subtitle: "Fires YES branch when rule holds" },
    FlowCatalogDescriptor { node_type: "cond-flat", family: FlowFamily::Condition, title: "While Flat", subtitle: "Only enter with zero open position" },
    FlowCatalogDescriptor { node_type: "cond-cooldown", family: FlowFamily::Condition, title: "Cooldown", subtitle: "Minimum wait between fills" },
    FlowCatalogDescriptor { node_type: "cond-branch", family: FlowFamily::Condition, title: "Long / Short Router", subtitle: "Splits bullish & bearish signals into Long/Short legs" },
    FlowCatalogDescriptor { node_type: "cond-all", family: FlowFamily::Condition, title: "AND / OR Gate", subtitle: "Combine 2+ Strategy blocks with AND or OR" },
    FlowCatalogDescriptor { node_type: "cond-filter", family: FlowFamily::Condition, title: "Return Filter", subtitle: "Require an additional price move before entering" },
    FlowCatalogDescriptor { node_type: "risk-size", family: FlowFamily::Risk, title: "Order Size & Cap", subtitle: "Fixed USD notional & daily stop" },
    FlowCatalogDescriptor { node_type: "risk-guard", family: FlowFamily::Risk, title: "Risk & Sizing Guard", subtitle: "% size, TP/SL, max inventory & daily loss stop" },
    FlowCatalogDescriptor { node_type: "risk-hold", family: FlowFamily::Risk, title: "Hold & Exit Timer", subtitle: "Close cleanly after fixed window" },
    FlowCatalogDescriptor { node_type: "risk-stale", family: FlowFamily::Risk, title: "Stale-Feed Cutoff", subtitle: "Blocks trading if quote ages out" },
    FlowCatalogDescriptor { node_type: "act-buy", family: FlowFamily::Action, title: "Order", subtitle: "Market or Limit order; wire two or side=both for 2-sided MM" },
    FlowCatalogDescriptor { node_type: "act-maker", family: FlowFamily::Action, title: "Maker Quote (± bps)", subtitle: "Two-sided resting limit book quotes" },
    FlowCatalogDescriptor { node_type: "act-exit", family: FlowFamily::Action, title: "Exit / Reduce-Only", subtitle: "Flatten position cleanly on signal" },
];

pub const CUSTOM_MODEL_FORMULA_VARS: &[&str] = &[
    "ret", "ret1", "ret3", "ret5", "ret10", "mom", "vol", "vol_z", "flow", "imb", "rsi", "z",
    "bb_z", "vwap_z", "ema_gap", "range_pos", "wick_skew", "mid",
];

pub const CUSTOM_MODEL_ALLOWED_FUNCTIONS: &[&str] = &[
    "abs", "min", "max", "tanh", "sigmoid", "clamp", "sqrt", "log", "exp", "sign",
];

/// Ergonomic builder for Defiance AI Studio FlowGraphs.
#[derive(Debug, Clone)]
pub struct FlowBuilder {
    id: String,
    name: String,
    version: u32,
    research_study: Option<String>,
    home_market: Option<String>,
    markets: Vec<FlowMarketRole>,
    references: Vec<FlowReference>,
    nodes: Vec<FlowNode>,
    edges: Vec<FlowEdge>,
}

impl FlowBuilder {
    pub fn new(id: impl Into<String>, name: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            name: name.into(),
            version: 1,
            research_study: None,
            home_market: None,
            markets: Vec::new(),
            references: Vec::new(),
            nodes: Vec::new(),
            edges: Vec::new(),
        }
    }

    pub fn version(mut self, version: u32) -> Self {
        self.version = version;
        self
    }

    pub fn research_study(mut self, kind: impl Into<String>) -> Self {
        self.research_study = Some(kind.into());
        self
    }

    pub fn market(mut self, asset: impl AsRef<str>, can_trade: bool) -> Self {
        let upper = asset.as_ref().trim().to_uppercase();
        if self.home_market.is_none() {
            self.home_market = Some(upper.clone());
        }
        self.markets.push(FlowMarketRole {
            asset: upper,
            can_trade,
        });
        self
    }

    pub fn reference(mut self, reference: FlowReference) -> Self {
        self.references.push(reference);
        self
    }

    pub fn node<K, P, I>(
        mut self,
        id: impl Into<String>,
        node_type: impl Into<String>,
        params: I,
    ) -> Self
    where
        K: Into<String>,
        P: Into<FlowParam>,
        I: IntoIterator<Item = (K, P)>,
    {
        let idx = self.nodes.len();
        let map = params
            .into_iter()
            .map(|(k, v)| (k.into(), v.into()))
            .collect();
        self.nodes.push(FlowNode {
            id: id.into(),
            node_type: node_type.into(),
            title: None,
            x: 24.0 + (idx as f64) * 420.0,
            y: 108.0,
            params: map,
        });
        self
    }

    pub fn connect(mut self, from: impl Into<String>, to: impl Into<String>) -> Self {
        let idx = self.edges.len() + 1;
        self.edges.push(FlowEdge {
            id: format!("e-{idx}"),
            from: from.into(),
            from_port: "out".to_string(),
            to: to.into(),
            to_port: "in".to_string(),
            label: None,
        });
        self
    }

    pub fn connect_ports(
        mut self,
        from: impl Into<String>,
        from_port: impl Into<String>,
        to: impl Into<String>,
        to_port: impl Into<String>,
        label: Option<String>,
    ) -> Self {
        let idx = self.edges.len() + 1;
        self.edges.push(FlowEdge {
            id: format!("e-{idx}"),
            from: from.into(),
            from_port: from_port.into(),
            to: to.into(),
            to_port: to_port.into(),
            label,
        });
        self
    }

    pub fn build(self) -> Result<FlowGraph> {
        let graph = FlowGraph {
            id: self.id,
            research_study: self.research_study,
            name: self.name,
            version: self.version,
            template_id: None,
            home_market: self.home_market,
            markets: if self.markets.is_empty() {
                None
            } else {
                Some(self.markets)
            },
            references: if self.references.is_empty() {
                None
            } else {
                Some(self.references)
            },
            nodes: self.nodes,
            edges: self.edges,
        };
        let errors = validate_flow_graph(&graph, false);
        if !errors.is_empty() {
            return Err(DefianceError::InvalidInput(format!(
                "Invalid FlowGraph: {}",
                errors.join("; ")
            )));
        }
        Ok(graph)
    }
}

/// Validate a FlowGraph structurally and optionally check node types against `FLOW_CATALOG_NODES`.
pub fn validate_flow_graph(graph: &FlowGraph, check_node_types: bool) -> Vec<String> {
    let mut errors = Vec::new();
    let known: Option<HashSet<&str>> = if check_node_types {
        Some(FLOW_CATALOG_NODES.iter().map(|n| n.node_type).collect())
    } else {
        None
    };
    if graph.id.trim().is_empty() {
        errors.push("graph.id is required".to_string());
    }
    if graph.name.trim().is_empty() {
        errors.push("graph.name is required".to_string());
    }
    if graph.nodes.is_empty() {
        errors.push("graph.nodes must contain at least one node".to_string());
    }
    let mut node_ids = HashSet::new();
    for node in &graph.nodes {
        if node.id.trim().is_empty() {
            errors.push("every node requires a non-empty id".to_string());
        }
        if !node_ids.insert(node.id.as_str()) {
            errors.push(format!("duplicate node id: {}", node.id));
        }
        if node.node_type.trim().is_empty() {
            errors.push(format!("node {} requires a type", node.id));
        } else if let Some(ref set) = known {
            if !set.contains(node.node_type.as_str()) {
                errors.push(format!(
                    "node {} has a type not in the flow catalog: {}",
                    node.id, node.node_type
                ));
            }
        }
    }
    for edge in &graph.edges {
        if !node_ids.contains(edge.from.as_str()) {
            errors.push(format!(
                "edge {} references unknown source node {}",
                edge.id, edge.from
            ));
        }
        if !node_ids.contains(edge.to.as_str()) {
            errors.push(format!(
                "edge {} references unknown target node {}",
                edge.id, edge.to
            ));
        }
        if edge.from == edge.to {
            errors.push(format!(
                "edge {} cannot form a self-loop on {}",
                edge.id, edge.from
            ));
        }
    }
    errors
}

/// Return a clone with `template_id` stripped so Studio replays the flow as written.
pub fn without_template_id(graph: &FlowGraph) -> FlowGraph {
    let mut cloned = graph.clone();
    cloned.template_id = None;
    cloned
}

/// True when a Studio report is a stored template report rather than a live replay of `flow`.
pub fn is_stored_template_report(flow: &FlowGraph, report: &Value) -> bool {
    let Some(tid) = flow.template_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) else {
        return false;
    };
    let Some(engine) = report.get("engine_version").and_then(Value::as_str) else {
        return false;
    };
    engine == tid || engine.starts_with(&format!("{tid}-v"))
}
