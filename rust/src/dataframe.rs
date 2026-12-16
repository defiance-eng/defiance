use crate::dataframe_visuals::{
    render_backtest_card_svg, render_backtest_report_html, BacktestCardOptions, BacktestHtmlOptions,
};
use crate::error::{DefianceError, Result};
use crate::prompt::{apply_compiled_prompt, compile_prompt, CompiledPromptPlan};
use chrono::{DateTime, NaiveDate, NaiveDateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};
use std::path::Path;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum CellValue {
    Null,
    Bool(bool),
    Number(f64),
    String(String),
}

impl CellValue {
    pub fn as_f64(&self) -> Option<f64> {
        match self {
            CellValue::Number(n) if n.is_finite() => Some(*n),
            CellValue::String(s) => parse_strict_number(s),
            CellValue::Bool(b) => Some(if *b { 1.0 } else { 0.0 }),
            _ => None,
        }
    }

    pub fn as_str(&self) -> Option<&str> {
        match self {
            CellValue::String(s) => Some(s.as_str()),
            _ => None,
        }
    }
}

impl From<f64> for CellValue {
    fn from(v: f64) -> Self {
        Self::Number(v)
    }
}
impl From<i64> for CellValue {
    fn from(v: i64) -> Self {
        Self::Number(v as f64)
    }
}
impl From<i32> for CellValue {
    fn from(v: i32) -> Self {
        Self::Number(v as f64)
    }
}
impl From<bool> for CellValue {
    fn from(v: bool) -> Self {
        Self::Bool(v)
    }
}
impl From<&str> for CellValue {
    fn from(v: &str) -> Self {
        Self::String(v.to_string())
    }
}
impl From<String> for CellValue {
    fn from(v: String) -> Self {
        Self::String(v)
    }
}
impl From<&Value> for CellValue {
    fn from(v: &Value) -> Self {
        match v {
            Value::Null => CellValue::Null,
            Value::Bool(b) => CellValue::Bool(*b),
            Value::Number(n) => n
                .as_f64()
                .filter(|x| x.is_finite())
                .map(CellValue::Number)
                .unwrap_or(CellValue::Null),
            Value::String(s) => CellValue::String(s.clone()),
            other => CellValue::String(other.to_string()),
        }
    }
}

pub type DataframeRow = BTreeMap<String, CellValue>;

#[derive(Debug, Clone)]
pub enum DataframeInput {
    Rows(Vec<DataframeRow>),
    /// Replay previously parsed or sliced bars, revalidating OHLCV and preserving millisecond units.
    Bars(Vec<DataframeBar>),
    Columns(BTreeMap<String, Vec<CellValue>>),
    Csv(String),
    Json(Value),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataframeBar {
    pub index: usize,
    pub ts: i64,
    pub iso: String,
    pub open: f64,
    pub high: f64,
    pub low: f64,
    pub close: f64,
    pub volume: f64,
    pub features: BTreeMap<String, CellValue>,
}

impl DataframeBar {
    pub fn feature_f64(&self, key: &str) -> Option<f64> {
        read_bar_column(self, key)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TradeSide {
    Long,
    Short,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SignalAction {
    Long,
    Short,
    Close,
    Reduce,
    Update,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FeeTier {
    Maker,
    Taker,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OrderType {
    Market,
    Limit,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FundingRateUnit {
    Decimal,
    Pct,
    Bps,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FillOn {
    NextOpen,
    Close,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TradeExitReason {
    Signal,
    PartialExit,
    TakeProfit,
    StopLoss,
    TrailingStop,
    BreakevenStop,
    Liquidation,
    HoldLimit,
    Flip,
    EndOfData,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RuleOperator {
    #[serde(alias = ">")]
    Gt,
    #[serde(alias = ">=")]
    Gte,
    #[serde(alias = "<")]
    Lt,
    #[serde(alias = "<=")]
    Lte,
    CrossAbove,
    CrossBelow,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataframeRuleSpec {
    pub column: String,
    pub operator: RuleOperator,
    pub threshold: f64,
    #[serde(default = "default_long_side")]
    pub side: TradeSide,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit_column: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit_operator: Option<RuleOperator>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit_threshold: Option<f64>,
}

impl DataframeRuleSpec {
    pub fn new(column: impl Into<String>, operator: RuleOperator, threshold: f64) -> Self {
        Self {
            column: column.into(),
            operator,
            threshold,
            side: TradeSide::Long,
            exit_column: None,
            exit_operator: None,
            exit_threshold: None,
        }
    }

    pub fn side(mut self, side: TradeSide) -> Self {
        self.side = side;
        self
    }

    /// Use an independent column for exits. Legacy rules without an exit
    /// column still evaluate the exit condition on the entry column.
    pub fn exit_when(
        mut self,
        column: impl Into<String>,
        operator: RuleOperator,
        threshold: f64,
    ) -> Self {
        self.exit_column = Some(column.into());
        self.exit_operator = Some(operator);
        self.exit_threshold = Some(threshold);
        self
    }
}

fn default_long_side() -> TradeSide {
    TradeSide::Long
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TakeProfitTarget {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profit_pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub price: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub atr_multiple: Option<f64>,
    pub close_pct: f64,
    #[serde(default)]
    pub of_initial: bool,
    #[serde(default)]
    pub move_stop_to_breakeven: bool,
    #[serde(default)]
    pub activate_trailing_stop: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fee_tier: Option<FeeTier>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

impl TakeProfitTarget {
    pub fn profit_pct(profit_pct: f64, close_pct: f64) -> Self {
        Self {
            profit_pct: Some(profit_pct),
            price: None,
            atr_multiple: None,
            close_pct,
            of_initial: false,
            move_stop_to_breakeven: false,
            activate_trailing_stop: false,
            fee_tier: None,
            reason: None,
        }
    }

    pub fn atr_multiple(atr_multiple: f64, close_pct: f64) -> Self {
        Self {
            profit_pct: None,
            price: None,
            atr_multiple: Some(atr_multiple),
            close_pct,
            of_initial: false,
            move_stop_to_breakeven: false,
            activate_trailing_stop: false,
            fee_tier: None,
            reason: None,
        }
    }

    pub fn fee_tier(mut self, value: FeeTier) -> Self {
        self.fee_tier = Some(value);
        self
    }

    pub fn of_initial(mut self, yes: bool) -> Self {
        self.of_initial = yes;
        self
    }

    pub fn move_stop_to_breakeven(mut self, yes: bool) -> Self {
        self.move_stop_to_breakeven = yes;
        self
    }

    pub fn activate_trailing_stop(mut self, yes: bool) -> Self {
        self.activate_trailing_stop = yes;
        self
    }

    pub fn reason(mut self, reason: impl Into<String>) -> Self {
        self.reason = Some(reason.into());
        self
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SignalOrder {
    pub side: SignalAction,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size_pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size_usd: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pct_of_initial: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub leverage: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub order_type: Option<OrderType>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fee_tier: Option<FeeTier>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub take_profit_pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stop_loss_pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stop_loss_price: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub take_profit_price: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stop_loss_atr: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub take_profit_atr: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trailing_stop_pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trailing_stop_atr: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trailing_activation_pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub breakeven_trigger_pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub breakeven_offset_pct: Option<f64>,
    #[serde(default)]
    pub move_stop_to_breakeven: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub take_profit_targets: Option<Vec<TakeProfitTarget>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hold_bars: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

impl SignalOrder {
    pub fn new(side: SignalAction) -> Self {
        Self {
            side,
            size_pct: None,
            size_usd: None,
            pct: None,
            pct_of_initial: None,
            leverage: None,
            order_type: None,
            fee_tier: None,
            take_profit_pct: None,
            stop_loss_pct: None,
            stop_loss_price: None,
            take_profit_price: None,
            stop_loss_atr: None,
            take_profit_atr: None,
            trailing_stop_pct: None,
            trailing_stop_atr: None,
            trailing_activation_pct: None,
            breakeven_trigger_pct: None,
            breakeven_offset_pct: None,
            move_stop_to_breakeven: false,
            take_profit_targets: None,
            hold_bars: None,
            reason: None,
        }
    }

    pub fn long() -> Self {
        Self::new(SignalAction::Long)
    }

    pub fn short() -> Self {
        Self::new(SignalAction::Short)
    }

    pub fn close() -> Self {
        Self::new(SignalAction::Close)
    }

    pub fn reduce(pct: f64) -> Self {
        let mut s = Self::new(SignalAction::Reduce);
        s.pct = Some(pct);
        s
    }

    /// Reduce by a percentage of the original position, independent of earlier exits.
    pub fn reduce_initial(pct: f64) -> Self {
        let mut order = Self::new(SignalAction::Reduce);
        order.pct_of_initial = Some(pct);
        order
    }

    pub fn update() -> Self {
        Self::new(SignalAction::Update)
    }

    pub fn size_usd(mut self, value: f64) -> Self {
        self.size_usd = Some(value);
        self
    }

    pub fn size_pct(mut self, value: f64) -> Self {
        self.size_pct = Some(value);
        self
    }

    pub fn fee_tier(mut self, value: FeeTier) -> Self {
        self.fee_tier = Some(value);
        self
    }

    pub fn take_profit_price(mut self, value: f64) -> Self {
        self.take_profit_price = Some(value);
        self
    }

    pub fn stop_loss_atr(mut self, value: f64) -> Self {
        self.stop_loss_atr = Some(value);
        self
    }

    pub fn take_profit_atr(mut self, value: f64) -> Self {
        self.take_profit_atr = Some(value);
        self
    }

    pub fn trailing_stop_pct(mut self, value: f64) -> Self {
        self.trailing_stop_pct = Some(value);
        self
    }

    pub fn trailing_activation_pct(mut self, value: f64) -> Self {
        self.trailing_activation_pct = Some(value);
        self
    }

    pub fn take_profit_targets(mut self, value: Vec<TakeProfitTarget>) -> Self {
        self.take_profit_targets = Some(value);
        self
    }

    pub fn stop_loss_pct(mut self, value: f64) -> Self {
        self.stop_loss_pct = Some(value);
        self
    }

    pub fn take_profit_pct(mut self, value: f64) -> Self {
        self.take_profit_pct = Some(value);
        self
    }

    pub fn breakeven_trigger_pct(mut self, value: f64) -> Self {
        self.breakeven_trigger_pct = Some(value);
        self
    }

    pub fn breakeven_offset_pct(mut self, value: f64) -> Self {
        self.breakeven_offset_pct = Some(value);
        self
    }

    pub fn hold_bars(mut self, value: usize) -> Self {
        self.hold_bars = Some(value);
        self
    }

    pub fn order_type(mut self, order_type: OrderType) -> Self {
        self.order_type = Some(order_type);
        self
    }

    pub fn leverage(mut self, leverage: f64) -> Self {
        self.leverage = Some(leverage);
        self
    }

    pub fn move_stop_to_breakeven(mut self, yes: bool) -> Self {
        self.move_stop_to_breakeven = yes;
        self
    }

    pub fn stop_loss_price(mut self, px: f64) -> Self {
        self.stop_loss_price = Some(px);
        self
    }

    pub fn trailing_stop_atr(mut self, mult: f64) -> Self {
        self.trailing_stop_atr = Some(mult);
        self
    }

    pub fn reason(mut self, reason: impl Into<String>) -> Self {
        self.reason = Some(reason.into());
        self
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenPositionState {
    pub position_id: usize,
    pub side: TradeSide,
    pub entry_ts: i64,
    pub entry_iso: String,
    pub entry_index: usize,
    pub entry_price: f64,
    pub size_usd: f64,
    pub initial_size_usd: f64,
    pub notional_usd: f64,
    pub initial_notional_usd: f64,
    pub remaining_pct: f64,
    pub leverage: f64,
    pub entry_fee_tier: FeeTier,
    pub high_water_price: f64,
    pub low_water_price: f64,
    pub current_stop_price: Option<f64>,
    pub current_take_profit_price: Option<f64>,
    pub liquidation_price: Option<f64>,
    pub breakeven_active: bool,
    pub trailing_active: bool,
    pub accrued_funding_usd: f64,
    pub partial_exits_count: usize,
}

/// Strictly causal context passed to a strategy callback on bar `index`.
pub struct StrategyContext<'a> {
    pub index: usize,
    pub history: &'a [DataframeBar],
    pub prev_bar: Option<&'a DataframeBar>,
    pub bars_in_position: usize,
    pub position: Option<&'a OpenPositionState>,
    pub cash: f64,
    pub equity: f64,
    pub price_move_pct: f64,
    pub unrealized_pct: f64,
    pub atr: Option<f64>,
}

pub type StrategyCallback = Box<dyn Fn(&DataframeBar, &StrategyContext<'_>) -> Option<SignalOrder>>;

// Track explicitly supplied defaults so a prompt cannot replace e.g. a deliberate
// 1x override with a 10x instruction or re-enable funding after a zero override.
#[doc(hidden)]
#[derive(Default)]
pub struct ExplicitOptions {
    pub(crate) leverage: bool,
    pub(crate) size_pct: bool,
    pub(crate) fee_bps: bool,
    pub(crate) entry_fee_tier: bool,
    pub(crate) slippage_bps: bool,
    pub(crate) funding_rate_bps: bool,
    pub(crate) funding_interval_hours: bool,
}

pub struct BacktestOptions {
    #[doc(hidden)]
    pub explicit: ExplicitOptions,
    pub pair: String,
    pub name: Option<String>,
    pub description: Option<String>,
    pub interval: Option<String>,
    pub venue: Option<String>,
    pub initial_cash: f64,
    pub size_pct: f64,
    pub size_usd: Option<f64>,
    pub leverage: f64,
    pub leverage_column: Option<String>,
    pub fee_bps: f64,
    pub maker_fee_bps: Option<f64>,
    pub taker_fee_bps: Option<f64>,
    pub entry_fee_tier: FeeTier,
    pub exit_fee_tier: FeeTier,
    pub tp_fee_tier: Option<FeeTier>,
    pub slippage_bps: f64,
    pub funding_rate_bps: f64,
    pub funding_rate_column: Option<String>,
    pub funding_price_column: Option<String>,
    pub funding_rate_unit: FundingRateUnit,
    pub funding_interval_hours: f64,
    pub enable_liquidation: bool,
    pub maintenance_margin_pct: f64,
    pub take_profit_pct: Option<f64>,
    pub stop_loss_pct: Option<f64>,
    pub stop_loss_atr: Option<f64>,
    pub take_profit_atr: Option<f64>,
    pub atr_period: usize,
    pub atr_column: Option<String>,
    pub trailing_stop_pct: Option<f64>,
    pub trailing_stop_atr: Option<f64>,
    pub trailing_activation_pct: Option<f64>,
    pub breakeven_trigger_pct: Option<f64>,
    pub breakeven_offset_pct: Option<f64>,
    pub take_profit_targets: Option<Vec<TakeProfitTarget>>,
    pub hold_bars: Option<usize>,
    pub fill_on: FillOn,
    pub allow_flip: bool,
    pub walk_forward_folds: Option<usize>,
    pub signal_column: Option<String>,
    pub rule: Option<DataframeRuleSpec>,
    pub prompt: Option<String>,
    pub strategy: Option<StrategyCallback>,
}

impl BacktestOptions {
    pub fn new(pair: impl Into<String>) -> Self {
        Self {
            explicit: ExplicitOptions::default(),
            pair: pair.into(),
            name: None,
            description: None,
            interval: None,
            venue: None,
            initial_cash: 10_000.0,
            size_pct: 100.0,
            size_usd: None,
            leverage: 1.0,
            leverage_column: None,
            fee_bps: 5.0,
            maker_fee_bps: None,
            taker_fee_bps: None,
            entry_fee_tier: FeeTier::Taker,
            exit_fee_tier: FeeTier::Taker,
            tp_fee_tier: None,
            slippage_bps: 0.0,
            funding_rate_bps: 0.0,
            funding_rate_column: None,
            funding_price_column: None,
            funding_rate_unit: FundingRateUnit::Decimal,
            funding_interval_hours: 8.0,
            enable_liquidation: true,
            maintenance_margin_pct: 0.5,
            take_profit_pct: None,
            stop_loss_pct: None,
            stop_loss_atr: None,
            take_profit_atr: None,
            atr_period: 14,
            atr_column: None,
            trailing_stop_pct: None,
            trailing_stop_atr: None,
            trailing_activation_pct: None,
            breakeven_trigger_pct: None,
            breakeven_offset_pct: None,
            take_profit_targets: None,
            hold_bars: None,
            fill_on: FillOn::NextOpen,
            allow_flip: true,
            walk_forward_folds: None,
            signal_column: None,
            rule: None,
            prompt: None,
            strategy: None,
        }
    }

    pub fn name(mut self, name: impl Into<String>) -> Self {
        self.name = Some(name.into());
        self
    }

    pub fn description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }

    pub fn venue(mut self, venue: impl Into<String>) -> Self {
        self.venue = Some(venue.into());
        self
    }

    pub fn interval(mut self, value: impl Into<String>) -> Self {
        self.interval = Some(value.into());
        self
    }

    pub fn breakeven_offset_pct(mut self, value: f64) -> Self {
        self.breakeven_offset_pct = Some(value);
        self
    }

    pub fn enable_liquidation(mut self, value: bool) -> Self {
        self.enable_liquidation = value;
        self
    }

    pub fn allow_flip(mut self, value: bool) -> Self {
        self.allow_flip = value;
        self
    }

    pub fn maintenance_margin_pct(mut self, value: f64) -> Self {
        self.maintenance_margin_pct = value;
        self
    }

    pub fn initial_cash(mut self, cash: f64) -> Self {
        self.initial_cash = cash;
        self
    }

    pub fn size_pct(mut self, pct: f64) -> Self {
        self.explicit.size_pct = true;
        self.size_pct = pct;
        self
    }

    pub fn size_usd(mut self, usd: f64) -> Self {
        self.size_usd = Some(usd);
        self
    }

    pub fn leverage(mut self, lev: f64) -> Self {
        self.explicit.leverage = true;
        self.leverage = lev;
        self
    }

    pub fn leverage_column(mut self, col: impl Into<String>) -> Self {
        self.leverage_column = Some(col.into());
        self
    }

    pub fn fee_bps(mut self, bps: f64) -> Self {
        self.explicit.fee_bps = true;
        self.fee_bps = bps;
        self
    }

    pub fn maker_fee_bps(mut self, bps: f64) -> Self {
        self.maker_fee_bps = Some(bps);
        self
    }

    pub fn taker_fee_bps(mut self, bps: f64) -> Self {
        self.taker_fee_bps = Some(bps);
        self
    }

    pub fn entry_fee_tier(mut self, tier: FeeTier) -> Self {
        self.explicit.entry_fee_tier = true;
        self.entry_fee_tier = tier;
        self
    }

    pub fn tp_fee_tier(mut self, tier: FeeTier) -> Self {
        self.tp_fee_tier = Some(tier);
        self
    }

    pub fn exit_fee_tier(mut self, tier: FeeTier) -> Self {
        self.exit_fee_tier = tier;
        self
    }

    pub fn slippage_bps(mut self, bps: f64) -> Self {
        self.explicit.slippage_bps = true;
        self.slippage_bps = bps;
        self
    }

    pub fn funding_rate_bps(mut self, bps: f64) -> Self {
        self.explicit.funding_rate_bps = true;
        self.funding_rate_bps = bps;
        self
    }

    pub fn funding_rate_column(mut self, col: impl Into<String>) -> Self {
        self.funding_rate_column = Some(col.into());
        self
    }

    pub fn funding_price_column(mut self, col: impl Into<String>) -> Self {
        self.funding_price_column = Some(col.into());
        self
    }

    pub fn funding_rate_unit(mut self, unit: FundingRateUnit) -> Self {
        self.funding_rate_unit = unit;
        self
    }

    pub fn funding_interval_hours(mut self, hours: f64) -> Self {
        self.explicit.funding_interval_hours = true;
        self.funding_interval_hours = hours;
        self
    }

    pub fn stop_loss_pct(mut self, pct: f64) -> Self {
        self.stop_loss_pct = Some(pct);
        self
    }

    pub fn take_profit_pct(mut self, pct: f64) -> Self {
        self.take_profit_pct = Some(pct);
        self
    }

    pub fn stop_loss_atr(mut self, mult: f64) -> Self {
        self.stop_loss_atr = Some(mult);
        self
    }

    pub fn take_profit_atr(mut self, mult: f64) -> Self {
        self.take_profit_atr = Some(mult);
        self
    }

    pub fn atr_period(mut self, period: usize) -> Self {
        self.atr_period = period;
        self
    }

    pub fn fill_on(mut self, fill: FillOn) -> Self {
        self.fill_on = fill;
        self
    }

    pub fn walk_forward_folds(mut self, count: usize) -> Self {
        self.walk_forward_folds = Some(count);
        self
    }

    pub fn trailing_activation_pct(mut self, pct: f64) -> Self {
        self.trailing_activation_pct = Some(pct);
        self
    }

    pub fn atr_column(mut self, col: impl Into<String>) -> Self {
        self.atr_column = Some(col.into());
        self
    }

    pub fn trailing_stop_pct(mut self, pct: f64) -> Self {
        self.trailing_stop_pct = Some(pct);
        self
    }

    pub fn trailing_stop_atr(mut self, mult: f64) -> Self {
        self.trailing_stop_atr = Some(mult);
        self
    }

    pub fn breakeven_trigger_pct(mut self, pct: f64) -> Self {
        self.breakeven_trigger_pct = Some(pct);
        self
    }

    pub fn take_profit_targets(mut self, targets: Vec<TakeProfitTarget>) -> Self {
        self.take_profit_targets = Some(targets);
        self
    }

    pub fn hold_bars(mut self, bars: usize) -> Self {
        self.hold_bars = Some(bars);
        self
    }

    pub fn signal_column(mut self, col: impl Into<String>) -> Self {
        self.signal_column = Some(col.into());
        self
    }

    pub fn rule(mut self, rule: DataframeRuleSpec) -> Self {
        self.rule = Some(rule);
        self
    }

    pub fn prompt(mut self, prompt: impl Into<String>) -> Self {
        self.prompt = Some(prompt.into());
        self
    }

    pub fn strategy<F>(mut self, f: F) -> Self
    where
        F: Fn(&DataframeBar, &StrategyContext<'_>) -> Option<SignalOrder> + 'static,
    {
        self.strategy = Some(Box::new(f));
        self
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataframeTrade {
    pub id: usize,
    pub position_id: usize,
    pub side: TradeSide,
    pub is_partial: bool,
    pub closed_pct: f64,
    pub entry_ts: i64,
    pub entry_iso: String,
    pub exit_ts: i64,
    pub exit_iso: String,
    pub entry_price: f64,
    pub exit_price: f64,
    pub size_usd: f64,
    pub notional_usd: f64,
    pub leverage: f64,
    pub pnl_usd: f64,
    pub return_pct: f64,
    pub fees_usd: f64,
    pub funding_usd: f64,
    pub entry_fee_tier: FeeTier,
    pub exit_fee_tier: FeeTier,
    pub hold_bars: usize,
    pub exit_reason: TradeExitReason,
    pub trigger_reason: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WalkForwardFold {
    pub fold: usize,
    #[serde(rename = "from", alias = "fromIso")]
    pub from_iso: String,
    #[serde(rename = "through", alias = "toIso")]
    pub to_iso: String,
    pub bars: usize,
    pub return_pct: f64,
    pub buy_hold_pct: f64,
    pub max_drawdown_pct: f64,
    pub sharpe: Option<f64>,
    pub trades: usize,
    pub win_rate: Option<f64>,
    pub win_rate_pct: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataframeBacktestStats {
    pub initial_cash: f64,
    pub end_equity: f64,
    pub pnl_usd: f64,
    pub return_pct: f64,
    pub buy_hold_pct: f64,
    pub buy_hold_equity: f64,
    pub alpha_pct: f64,
    pub max_drawdown_pct: f64,
    pub sharpe: Option<f64>,
    pub sortino: Option<f64>,
    pub calmar: Option<f64>,
    pub profit_factor: Option<f64>,
    pub win_rate: Option<f64>,
    pub win_rate_pct: Option<f64>,
    pub position_win_rate_pct: Option<f64>,
    pub wins: usize,
    pub losses: usize,
    pub closed_trades: usize,
    pub completed_positions: usize,
    pub partial_exits: usize,
    pub liquidations: usize,
    pub avg_leverage: Option<f64>,
    pub max_leverage: Option<f64>,
    pub avg_win_pct: Option<f64>,
    pub avg_loss_pct: Option<f64>,
    pub avg_hold_bars: Option<f64>,
    pub total_fees_usd: f64,
    pub total_funding_usd: f64,
    pub bars: usize,
    pub from_iso: String,
    pub to_iso: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlowBlockSummary {
    pub data_title: String,
    pub data_subtitle: String,
    pub strategy_title: String,
    pub strategy_subtitle: String,
    pub order_title: String,
    pub order_subtitle: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataframeBacktestResult {
    pub pair: String,
    pub name: String,
    pub description: String,
    pub interval: String,
    pub venue: String,
    pub fee_bps: f64,
    pub maker_fee_bps: f64,
    pub taker_fee_bps: f64,
    pub slippage_bps: f64,
    pub funding_rate_bps: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub funding_rate_column: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub funding_rate_unit: Option<FundingRateUnit>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub funding_price_column: Option<String>,
    pub leverage: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub leverage_column: Option<String>,
    pub stats: DataframeBacktestStats,
    pub bars: Vec<DataframeBar>,
    pub trades: Vec<DataframeTrade>,
    pub equity_curve: Vec<(String, f64)>,
    pub benchmark_curve: Vec<(String, f64)>,
    pub drawdown_curve: Vec<(String, f64)>,
    pub funding_interval_hours: f64,
    pub fill_on: FillOn,
    pub walk_forward_folds: Vec<WalkForwardFold>,
    pub flow_summary: FlowBlockSummary,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub compiled_prompt: Option<CompiledPromptPlan>,
}

impl DataframeBacktestResult {
    pub fn to_svg(&self, options: BacktestCardOptions) -> String {
        render_backtest_card_svg(self, options)
    }

    pub fn save_svg(&self, path: impl AsRef<Path>, options: BacktestCardOptions) -> Result<()> {
        std::fs::write(path, self.to_svg(options))?;
        Ok(())
    }

    pub fn to_html(&self, options: BacktestHtmlOptions) -> String {
        render_backtest_report_html(self, options)
    }

    pub fn save_html(&self, path: impl AsRef<Path>, options: BacktestHtmlOptions) -> Result<()> {
        std::fs::write(path, self.to_html(options))?;
        Ok(())
    }
}

const TS_KEYS: &[&str] = &["ts", "timestamp", "time", "date", "datetime", "t"];
const OPEN_KEYS: &[&str] = &["open", "o"];
const HIGH_KEYS: &[&str] = &["high", "h"];
const LOW_KEYS: &[&str] = &["low", "l"];
const CLOSE_KEYS: &[&str] = &["close", "c", "price"];
const VOL_KEYS: &[&str] = &["volume", "vol", "v"];

fn parse_strict_number(raw: &str) -> Option<f64> {
    let t = raw.trim();
    if t.is_empty() {
        return None;
    }
    let val: f64 = t.parse().ok()?;
    if val.is_finite() {
        Some(val)
    } else {
        None
    }
}

fn parse_timestamp(raw: &CellValue, row: usize) -> Result<DateTime<Utc>> {
    let invalid =
        || DefianceError::InvalidInput(format!("Row {row}: invalid or missing timestamp"));
    let dt = match raw {
        CellValue::String(s) if parse_strict_number(s).is_none() => {
            let s = s.trim();
            if let Ok(dt) = DateTime::parse_from_rfc3339(s) {
                dt.to_utc()
            } else if let Ok(day) = NaiveDate::parse_from_str(s, "%Y-%m-%d") {
                day.and_hms_opt(0, 0, 0).ok_or_else(invalid)?.and_utc()
            } else {
                let normalized = s.replace(' ', "T");
                NaiveDateTime::parse_from_str(&normalized, "%Y-%m-%dT%H:%M:%S%.f")
                    .or_else(|_| NaiveDateTime::parse_from_str(&normalized, "%Y-%m-%dT%H:%M"))
                    .map_err(|_| invalid())?
                    .and_utc()
            }
        }
        CellValue::Number(_) | CellValue::String(_) => {
            let n = raw.as_f64().ok_or_else(invalid)?;
            let ms = if n.abs() < 1e11 { n * 1_000.0 } else { n };
            DateTime::from_timestamp_millis(ms.round() as i64).ok_or_else(invalid)?
        }
        _ => return Err(invalid()),
    };
    // Stay within the shared ISO calendar supported by all three runtimes.
    if !(-62_135_596_800_000..253_402_300_800_000).contains(&dt.timestamp_millis()) {
        return Err(invalid());
    }
    Ok(dt)
}

fn split_csv_line(line: &str) -> Result<Vec<String>> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut in_quotes = false;
    let chars: Vec<char> = line.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let ch = chars[i];
        if ch == '"' {
            if in_quotes && i + 1 < chars.len() && chars[i + 1] == '"' {
                cur.push('"');
                i += 2;
                continue;
            }
            in_quotes = !in_quotes;
        } else if ch == ',' && !in_quotes {
            out.push(cur.trim().to_string());
            cur.clear();
        } else {
            cur.push(ch);
        }
        i += 1;
    }
    if in_quotes {
        return Err(DefianceError::InvalidInput(
            "Unclosed quote in CSV row.".to_string(),
        ));
    }
    out.push(cur.trim().to_string());
    Ok(out)
}

fn parse_csv_rows(csv: &str) -> Result<Vec<DataframeRow>> {
    let lines: Vec<&str> = csv
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect();
    if lines.len() < 2 {
        return Err(DefianceError::InvalidInput(
            "CSV dataframe must contain a header row and at least one data row.".to_string(),
        ));
    }
    let headers: Vec<String> = split_csv_line(lines[0].trim_start_matches('\u{feff}'))?
        .into_iter()
        .map(|h| h.trim_matches('"').trim().to_string())
        .collect();
    let unique: HashSet<&str> = headers.iter().map(String::as_str).collect();
    if headers.iter().any(|h| h.is_empty()) || unique.len() != headers.len() {
        return Err(DefianceError::InvalidInput(
            "CSV column names must be present and unique.".to_string(),
        ));
    }
    let mut rows = Vec::with_capacity(lines.len() - 1);
    for (idx, line) in lines.iter().enumerate().skip(1) {
        let cells = split_csv_line(line)?;
        if cells.len() != headers.len() {
            return Err(DefianceError::InvalidInput(format!(
                "CSV row {idx} has an incorrect number of columns."
            )));
        }
        let mut row = BTreeMap::new();
        for (c, key) in headers.iter().enumerate() {
            let val = &cells[c];
            let lower_key = key.to_ascii_lowercase();
            let cell = if val.is_empty() {
                CellValue::Null
            } else if val.eq_ignore_ascii_case("true") {
                CellValue::Bool(true)
            } else if val.eq_ignore_ascii_case("false") {
                CellValue::Bool(false)
            } else if !TS_KEYS.contains(&lower_key.as_str()) {
                if let Some(n) = parse_strict_number(val) {
                    CellValue::Number(n)
                } else {
                    CellValue::String(val.clone())
                }
            } else {
                CellValue::String(val.clone())
            };
            row.insert(key.clone(), cell);
        }
        rows.push(row);
    }
    Ok(rows)
}

fn normalize_to_rows(input: &DataframeInput) -> Result<Vec<DataframeRow>> {
    match input {
        DataframeInput::Rows(r) => Ok(r.clone()),
        DataframeInput::Bars(bars) => bars
            .iter()
            .map(|bar| {
                let mut row = bar.features.clone();
                let ts =
                    DateTime::from_timestamp_millis(bar.ts).ok_or_else(|| invalid("timestamp"))?;
                row.insert(
                    "ts".into(),
                    ts.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
                        .into(),
                );
                for (k, v) in [
                    ("open", bar.open),
                    ("high", bar.high),
                    ("low", bar.low),
                    ("close", bar.close),
                    ("volume", bar.volume),
                ] {
                    row.insert(k.into(), v.into());
                }
                Ok(row)
            })
            .collect(),
        DataframeInput::Csv(s) => parse_csv_rows(s),
        DataframeInput::Columns(cols) => {
            if cols.is_empty() {
                return Err(DefianceError::InvalidInput(
                    "Columnar dataframe has no columns.".to_string(),
                ));
            }
            let len = cols.values().next().map(Vec::len).unwrap_or(0);
            for (k, v) in cols {
                if v.len() != len {
                    return Err(DefianceError::InvalidInput(format!(
                        "Column {k} length ({}) does not match expected length ({len}).",
                        v.len()
                    )));
                }
            }
            let mut rows = Vec::with_capacity(len);
            for i in 0..len {
                let mut row = BTreeMap::new();
                for (k, v) in cols {
                    row.insert(k.clone(), v[i].clone());
                }
                rows.push(row);
            }
            Ok(rows)
        }
        DataframeInput::Json(val) => match val {
            Value::Array(arr) => {
                let mut rows = Vec::with_capacity(arr.len());
                for item in arr {
                    let Some(obj) = item.as_object() else {
                        return Err(DefianceError::InvalidInput(
                            "JSON array dataframe must contain objects.".to_string(),
                        ));
                    };
                    let mut row = BTreeMap::new();
                    for (k, v) in obj {
                        row.insert(k.clone(), CellValue::from(v));
                    }
                    rows.push(row);
                }
                Ok(rows)
            }
            Value::Object(map) => {
                let mut cols = BTreeMap::new();
                for (k, v) in map {
                    let Some(arr) = v.as_array() else {
                        return Err(DefianceError::InvalidInput(format!(
                            "Column {k} must be a JSON array."
                        )));
                    };
                    cols.insert(k.clone(), arr.iter().map(CellValue::from).collect());
                }
                normalize_to_rows(&DataframeInput::Columns(cols))
            }
            Value::String(s) => parse_csv_rows(s),
            _ => Err(DefianceError::InvalidInput(
                "Unsupported JSON dataframe shape.".to_string(),
            )),
        },
    }
}

fn find_key<'a>(row: &'a DataframeRow, aliases: &[&str]) -> Option<&'a str> {
    for alias in aliases {
        for key in row.keys() {
            if key.eq_ignore_ascii_case(alias) {
                return Some(key.as_str());
            }
        }
    }
    None
}

/// Parse row records, columnar maps, CSV strings, or JSON into normalized causal `DataframeBar`s.
pub fn parse_dataframe(input: &DataframeInput) -> Result<Vec<DataframeBar>> {
    let rows = normalize_to_rows(input)?;
    if rows.len() < 2 {
        return Err(DefianceError::InvalidInput(
            "Dataframe must contain at least 2 bars.".to_string(),
        ));
    }
    let mut bars = Vec::with_capacity(rows.len());
    for (idx, row) in rows.iter().enumerate() {
        let ts_key = find_key(row, TS_KEYS).ok_or_else(|| {
            DefianceError::InvalidInput(format!("Row {idx}: missing timestamp column"))
        })?;
        let instant = parse_timestamp(&row[ts_key], idx)?;
        let ts = instant.timestamp_millis();
        let close_key = find_key(row, CLOSE_KEYS).ok_or_else(|| {
            DefianceError::InvalidInput(format!("Row {idx}: missing close/price column"))
        })?;
        let close = row[close_key]
            .as_f64()
            .filter(|_| !matches!(row[close_key], CellValue::Bool(_)))
            .ok_or_else(|| {
                DefianceError::InvalidInput(format!("Row {idx}: invalid close price"))
            })?;
        if close <= 0.0 {
            return Err(DefianceError::InvalidInput(format!(
                "Row {idx}: close price must be positive"
            )));
        }
        let open_key = find_key(row, OPEN_KEYS);
        let high_key = find_key(row, HIGH_KEYS);
        let low_key = find_key(row, LOW_KEYS);
        let vol_key = find_key(row, VOL_KEYS);

        let field = |key: Option<&str>, fallback: f64, allow_zero: bool| -> Result<f64> {
            let Some(k) = key else { return Ok(fallback) };
            match &row[k] {
                CellValue::Null => Ok(fallback),
                CellValue::String(s) if s.is_empty() => Ok(fallback),
                CellValue::Number(_) | CellValue::String(_) => row[k]
                    .as_f64()
                    .filter(|v| *v > 0. || (allow_zero && *v == 0.))
                    .ok_or_else(|| DefianceError::InvalidInput(format!("Row {idx}: invalid {k}"))),
                _ => Err(DefianceError::InvalidInput(format!(
                    "Row {idx}: invalid {k}"
                ))),
            }
        };
        let open = field(open_key, close, false)?;
        let high = field(high_key, open.max(close), false)?;
        let low = field(low_key, open.min(close), false)?;
        let volume = field(vol_key, 0., true)?;
        if high < open.max(close) || low > open.min(close) {
            return Err(DefianceError::InvalidInput(format!(
                "Row {idx}: inconsistent OHLC range."
            )));
        }

        let mut features = BTreeMap::new();
        for (k, v) in row {
            if Some(k.as_str()) == Some(ts_key)
                || Some(k.as_str()) == Some(close_key)
                || Some(k.as_str()) == open_key
                || Some(k.as_str()) == high_key
                || Some(k.as_str()) == low_key
                || Some(k.as_str()) == vol_key
            {
                continue;
            }
            features.insert(k.clone(), v.clone());
        }
        bars.push(DataframeBar {
            index: idx,
            ts,
            iso: instant.to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
            open,
            high,
            low,
            close,
            volume,
            features,
        });
    }

    bars.sort_by_key(|b| b.ts);
    for i in 1..bars.len() {
        if bars[i].ts <= bars[i - 1].ts {
            return Err(DefianceError::InvalidInput(format!(
                "Duplicate or non-increasing timestamp at {}",
                bars[i].iso
            )));
        }
    }
    for (i, b) in bars.iter_mut().enumerate() {
        b.index = i;
    }
    Ok(bars)
}

fn read_bar_column(bar: &DataframeBar, column: &str) -> Option<f64> {
    match column.to_ascii_lowercase().as_str() {
        "open" | "o" => Some(bar.open),
        "high" | "h" => Some(bar.high),
        "low" | "l" => Some(bar.low),
        "close" | "c" => Some(bar.close),
        "volume" | "v" => Some(bar.volume),
        _ => bar.features.get(column).and_then(|v| match v {
            CellValue::Bool(_) => None,
            _ => v.as_f64(),
        }),
    }
}

fn compute_causal_atr(
    bars: &[DataframeBar],
    period: usize,
    atr_column: Option<&str>,
) -> Vec<Option<f64>> {
    let n = bars.len();
    let mut out = vec![None; n];
    if let Some(col) = atr_column {
        for i in 0..n {
            out[i] = read_bar_column(&bars[i], col).filter(|v| v.is_finite() && *v > 0.0);
        }
        return out;
    }
    let p = period.max(1);
    let mut tr = vec![0.0; n];
    for i in 0..n {
        let hl = bars[i].high - bars[i].low;
        if i == 0 {
            tr[i] = hl;
        } else {
            let pc = bars[i - 1].close;
            tr[i] = hl
                .max((bars[i].high - pc).abs())
                .max((bars[i].low - pc).abs());
        }
    }
    if n < p {
        return out;
    }
    let mut atr: f64 = tr[..p].iter().sum::<f64>() / p as f64;
    if atr > 0.0 {
        out[p - 1] = Some(atr);
    }
    for i in p..n {
        atr = ((atr * (p as f64 - 1.0)) + tr[i]) / p as f64;
        if atr > 0.0 {
            out[i] = Some(atr);
        }
    }
    out
}

fn detect_interval(bars: &[DataframeBar]) -> (String, f64) {
    let mut diffs: Vec<i64> = bars
        .windows(2)
        .take(63)
        .map(|w| w[1].ts - w[0].ts)
        .collect();
    diffs.sort_unstable();
    let median = diffs[diffs.len() / 2];
    let units = [
        (604800000, "w"),
        (86400000, "d"),
        (3600000, "h"),
        (60000, "m"),
        (1000, "s"),
        (1, "ms"),
    ];
    let (unit, suffix) = units
        .into_iter()
        .find(|(unit, _)| median % unit == 0)
        .unwrap();
    (
        format!("{}{suffix}", median / unit),
        (365.25 * 86_400_000.0 / median as f64).max(1.0),
    )
}

fn eval_rule(op: RuleOperator, cur: f64, prev: Option<f64>, threshold: f64) -> bool {
    match op {
        RuleOperator::Gt => cur > threshold,
        RuleOperator::Gte => cur >= threshold,
        RuleOperator::Lt => cur < threshold,
        RuleOperator::Lte => cur <= threshold,
        RuleOperator::CrossAbove => prev
            .map(|p| p <= threshold && cur > threshold)
            .unwrap_or(false),
        RuleOperator::CrossBelow => prev
            .map(|p| p >= threshold && cur < threshold)
            .unwrap_or(false),
    }
}

fn eval_signal_column(bar: &DataframeBar, col: &str) -> Result<Option<SignalOrder>> {
    let Some(cell) = bar.features.get(col) else {
        return Ok(None);
    };
    let (order, label) = match cell {
        CellValue::Null => return Ok(None),
        CellValue::Number(v) if !v.is_finite() => return Ok(None),
        CellValue::String(s) if s.trim().is_empty() || s.trim().eq_ignore_ascii_case("hold") => {
            return Ok(None)
        }
        CellValue::String(s) if parse_strict_number(s).is_none() => {
            let order = match s.trim().to_ascii_lowercase().as_str() {
                "long" | "buy" | "true" => SignalOrder::long(),
                "short" | "sell" => SignalOrder::short(),
                "close" | "flat" | "exit" | "false" => SignalOrder::close(),
                _ => {
                    return Err(DefianceError::InvalidInput(format!(
                        "Unknown signal in {col} at {}",
                        bar.iso
                    )))
                }
            };
            (order, s.clone())
        }
        _ => {
            let n = cell.as_f64().ok_or_else(|| {
                DefianceError::InvalidInput(format!("Invalid signal at {}", bar.iso))
            })?;
            let order = if n > 0. {
                SignalOrder::long()
            } else if n < 0. {
                SignalOrder::short()
            } else {
                SignalOrder::close()
            };
            (order, n.to_string())
        }
    };
    Ok(Some(order.reason(format!("{col} = {label}"))))
}

#[derive(Debug, Clone)]
struct ResolvedTarget {
    level: f64,
    index: usize,
    close_pct: f64,
    of_initial: bool,
    move_stop_to_breakeven: bool,
    activate_trailing_stop: bool,
    fee_tier: Option<FeeTier>,
    reason: Option<String>,
}

#[derive(Debug, Clone)]
struct InternalPosition {
    position_id: usize,
    side: TradeSide,
    entry_ts: i64,
    entry_iso: String,
    entry_index: usize,
    entry_price: f64,
    size_usd: f64,
    initial_size_usd: f64,
    notional_usd: f64,
    initial_notional_usd: f64,
    remaining_pct: f64,
    leverage: f64,
    entry_fee_tier: FeeTier,
    remaining_entry_fee_usd: f64,
    high_water_price: f64,
    low_water_price: f64,
    trailing_price: Option<f64>,
    current_stop_price: Option<f64>,
    current_take_profit_price: Option<f64>,
    liquidation_price: Option<f64>,
    breakeven_active: bool,
    trailing_active: bool,
    wait_for_target: bool,
    accrued_funding_usd: f64,
    partial_exits_count: usize,
    take_profit_pct: Option<f64>,
    stop_loss_pct: Option<f64>,
    stop_loss_price: Option<f64>,
    take_profit_price: Option<f64>,
    trailing_stop_pct: Option<f64>,
    trailing_stop_atr: Option<f64>,
    trailing_activation_pct: Option<f64>,
    breakeven_trigger_pct: Option<f64>,
    breakeven_offset_pct: Option<f64>,
    hold_bars: Option<usize>,
    reason: Option<String>,
    targets: Vec<ResolvedTarget>,
    next_target: usize,
}

impl InternalPosition {
    fn snapshot(&self) -> OpenPositionState {
        OpenPositionState {
            position_id: self.position_id,
            side: self.side,
            entry_ts: self.entry_ts,
            entry_iso: self.entry_iso.clone(),
            entry_index: self.entry_index,
            entry_price: self.entry_price,
            size_usd: self.size_usd,
            initial_size_usd: self.initial_size_usd,
            notional_usd: self.notional_usd,
            initial_notional_usd: self.initial_notional_usd,
            remaining_pct: self.remaining_pct,
            leverage: self.leverage,
            entry_fee_tier: self.entry_fee_tier,
            high_water_price: self.high_water_price,
            low_water_price: self.low_water_price,
            current_stop_price: self.current_stop_price,
            current_take_profit_price: self.current_take_profit_price,
            liquidation_price: self.liquidation_price,
            breakeven_active: self.breakeven_active,
            trailing_active: self.trailing_active,
            accrued_funding_usd: self.accrued_funding_usd,
            partial_exits_count: self.partial_exits_count,
        }
    }
}

fn reached(delta: f64, level: f64) -> bool {
    delta >= -f64::EPSILON * 4.0 * level
}

fn compute_sharpe_and_sortino(
    curve: &[(String, f64)],
    bars_per_year: f64,
) -> (Option<f64>, Option<f64>) {
    if curve.len() < 4 {
        return (None, None);
    }
    let mut rets = Vec::with_capacity(curve.len() - 1);
    for w in curve.windows(2) {
        if w[0].1 > 0.0 {
            rets.push((w[1].1 - w[0].1) / w[0].1);
        }
    }
    if rets.len() < 3 {
        return (None, None);
    }
    let mean = rets.iter().sum::<f64>() / rets.len() as f64;
    let var = rets.iter().map(|r| (r - mean).powi(2)).sum::<f64>() / (rets.len() - 1) as f64;
    let std = var.sqrt();
    let ann = bars_per_year.sqrt();
    let sharpe = (std > 1e-12).then(|| (mean / std) * ann);

    let neg_sq: f64 = rets
        .iter()
        .filter(|r| **r < 0.0)
        .map(|r| r.powi(2))
        .sum::<f64>()
        / rets.len() as f64;
    let down_std = neg_sq.sqrt();
    let sortino = (down_std > 1e-12).then(|| (mean / down_std) * ann);
    (sharpe, sortino)
}

fn invalid(field: &str) -> DefianceError {
    DefianceError::InvalidInput(format!("Invalid {field}. Check range and units."))
}

fn in_range(name: &str, value: Option<f64>, min: f64, max: f64) -> Result<()> {
    if value.is_some_and(|v| !(min..=max).contains(&v)) {
        return Err(invalid(name));
    }
    Ok(())
}

fn positive(name: &str, v: Option<f64>) -> Result<()> {
    if v.is_some_and(|x| !x.is_finite() || x <= 0.) {
        return Err(invalid(name));
    }
    Ok(())
}

fn validate_targets(targets: &[TakeProfitTarget]) -> Result<()> {
    for t in targets {
        let mut levels = [t.price, t.profit_pct, t.atr_multiple]
            .into_iter()
            .flatten();
        let level = levels.next();
        if level.is_none() || levels.next().is_some() {
            return Err(invalid(
                "take-profit target (choose exactly one price, profit_pct or atr_multiple)",
            ));
        }
        positive("target price or distance", level)?;
        in_range("close_pct", Some(t.close_pct), 0.01, 100.)?;
    }
    Ok(())
}

impl SignalOrder {
    fn validate(&self) -> Result<()> {
        in_range("size_pct", self.size_pct, 0.01, 100.)?;
        positive("size_usd", self.size_usd)?;
        in_range("leverage", self.leverage, 0.1, 200.)?;
        in_range("pct", self.pct, 0.01, 100.)?;
        in_range("pct_of_initial", self.pct_of_initial, 0.01, 100.)?;
        if self.pct.is_some() && self.pct_of_initial.is_some() {
            return Err(invalid("reduction (choose pct or pct_of_initial)"));
        }
        if self.side == SignalAction::Reduce && self.pct.is_none() && self.pct_of_initial.is_none()
        {
            return Err(invalid("reduce requires pct or pct_of_initial"));
        }
        if self.hold_bars == Some(0) {
            return Err(invalid("hold_bars"));
        }
        in_range(
            "breakeven_offset_pct",
            self.breakeven_offset_pct,
            -100.,
            100.,
        )?;
        for (name, value) in [
            ("stop_loss_price", self.stop_loss_price),
            ("take_profit_price", self.take_profit_price),
            ("stop_loss_pct", self.stop_loss_pct),
            ("take_profit_pct", self.take_profit_pct),
            ("stop_loss_atr", self.stop_loss_atr),
            ("take_profit_atr", self.take_profit_atr),
            ("trailing_stop_pct", self.trailing_stop_pct),
            ("trailing_stop_atr", self.trailing_stop_atr),
            ("trailing_activation_pct", self.trailing_activation_pct),
            ("breakeven_trigger_pct", self.breakeven_trigger_pct),
        ] {
            positive(name, value)?;
        }
        validate_targets(self.take_profit_targets.as_deref().unwrap_or_default())
    }
}

fn validate_options(o: &BacktestOptions, bars: &[DataframeBar]) -> Result<()> {
    if o.pair.trim().is_empty() {
        return Err(invalid("pair"));
    }
    if [
        o.strategy.is_some(),
        o.signal_column.is_some(),
        o.rule.is_some(),
    ]
    .into_iter()
    .filter(|&v| v)
    .count()
        != 1
    {
        return Err(DefianceError::InvalidInput(
            "Provide exactly one of strategy, signal_column or rule.".into(),
        ));
    }
    if let Some(r) = &o.rule {
        if !r.threshold.is_finite()
            || r.exit_threshold.is_some_and(|x| !x.is_finite())
            || r.exit_threshold.is_some() != r.exit_operator.is_some()
            || (r.exit_column.is_some() && r.exit_operator.is_none())
        {
            return Err(invalid("rule thresholds or exit operator"));
        }
    }
    for col in [
        o.signal_column.as_ref(),
        o.leverage_column.as_ref(),
        o.funding_rate_column.as_ref(),
        o.funding_price_column.as_ref(),
        o.atr_column.as_ref(),
        o.rule.as_ref().map(|r| &r.column),
        o.rule.as_ref().and_then(|r| r.exit_column.as_ref()),
    ]
    .into_iter()
    .flatten()
    {
        let built_in = Some(col) != o.signal_column.as_ref()
            && matches!(
                col.to_ascii_lowercase().as_str(),
                "close" | "high" | "low" | "open" | "volume" | "c" | "h" | "l" | "o" | "v"
            );
        if col.trim().is_empty()
            || (!built_in && !bars.iter().any(|b| b.features.contains_key(col)))
        {
            return Err(DefianceError::InvalidInput(format!(
                "Unknown dataframe column: {col}"
            )));
        }
    }
    positive("initial_cash", Some(o.initial_cash))?;
    in_range("fee_bps", Some(o.fee_bps), 0., 10_000.)?;
    in_range("maker_fee_bps", o.maker_fee_bps, 0., 10_000.)?;
    in_range("taker_fee_bps", o.taker_fee_bps, 0., 10_000.)?;
    if !(0.0..10_000.).contains(&o.slippage_bps) {
        return Err(invalid("slippage_bps"));
    }
    if !o.funding_rate_bps.is_finite() {
        return Err(invalid("funding_rate_bps"));
    }
    in_range(
        "funding_interval_hours",
        Some(o.funding_interval_hours),
        0.25,
        9_007_199_254_740_991. / 3_600_000.,
    )?;
    in_range(
        "maintenance_margin_pct",
        Some(o.maintenance_margin_pct),
        0.,
        50.,
    )?;
    if o.atr_period == 0 {
        return Err(invalid("atr_period"));
    }
    // Defaults and per-signal overrides must accept exactly the same units.
    SignalOrder {
        size_pct: Some(o.size_pct),
        size_usd: o.size_usd,
        leverage: Some(o.leverage),
        hold_bars: o.hold_bars,
        breakeven_trigger_pct: o.breakeven_trigger_pct,
        breakeven_offset_pct: o.breakeven_offset_pct,
        take_profit_pct: o.take_profit_pct,
        stop_loss_pct: o.stop_loss_pct,
        stop_loss_atr: o.stop_loss_atr,
        take_profit_atr: o.take_profit_atr,
        trailing_stop_pct: o.trailing_stop_pct,
        trailing_stop_atr: o.trailing_stop_atr,
        trailing_activation_pct: o.trailing_activation_pct,
        ..SignalOrder::long()
    }
    .validate()?;
    validate_targets(o.take_profit_targets.as_deref().unwrap_or_default())
}

/// Run a strictly causal backtest on any custom OHLCV + feature dataframe.
pub fn backtest_dataframe(
    input: &DataframeInput,
    mut options: BacktestOptions,
) -> Result<DataframeBacktestResult> {
    let bars = parse_dataframe(input)?;
    let compiled_prompt = if let Some(ref prompt) = options.prompt {
        if options.strategy.is_some() || options.signal_column.is_some() || options.rule.is_some() {
            return Err(DefianceError::InvalidInput(
                "Provide exactly one of strategy, signal_column, rule or prompt.".into(),
            ));
        }
        let plan = compile_prompt(&bars, prompt)?;
        apply_compiled_prompt(&mut options, &bars, &plan);
        Some(plan)
    } else {
        None
    };
    validate_options(&options, &bars)?;
    let (detected_interval, bars_per_year) = detect_interval(&bars);
    let interval = options.interval.clone().unwrap_or(detected_interval);
    let atr_series = compute_causal_atr(&bars, options.atr_period, options.atr_column.as_deref());

    let maker_fee_bps = options.maker_fee_bps.unwrap_or(options.fee_bps);
    let taker_fee_bps = options.taker_fee_bps.unwrap_or(options.fee_bps);
    let default_tp_fee_tier = options
        .tp_fee_tier
        .unwrap_or(if options.maker_fee_bps.is_some() {
            FeeTier::Maker
        } else {
            FeeTier::Taker
        });
    let slippage_bps = options.slippage_bps;
    let funding_interval_ms = (options.funding_interval_hours * 3_600_000.0).round() as i64;
    let maint_rate = options.maintenance_margin_pct / 100.0;

    let strategy_title = if let Some(ref plan) = compiled_prompt {
        plan.summary.clone()
    } else if let Some(ref col) = options.signal_column {
        format!("{col} signal")
    } else if let Some(ref r) = options.rule {
        format!("{} {:?}", r.column, r.operator)
    } else {
        "Custom signal".to_string()
    };
    let strategy_subtitle = if compiled_prompt.is_some() {
        "Compiled from natural-language prompt".to_string()
    } else if let Some(ref col) = options.signal_column {
        format!("Precomputed {col} column")
    } else if let Some(ref r) = options.rule {
        format!("{} threshold {}", r.column, r.threshold)
    } else {
        "Causal Rust strategy callback".to_string()
    };

    let fee_rate_for = |tier: FeeTier| -> f64 {
        match tier {
            FeeTier::Maker => maker_fee_bps / 10_000.0,
            FeeTier::Taker => taker_fee_bps / 10_000.0,
        }
    };

    let resolve_fee_tier = |order: &SignalOrder, fallback: FeeTier| -> FeeTier {
        if let Some(t) = order.fee_tier {
            return t;
        }
        match order.order_type {
            Some(OrderType::Limit) => FeeTier::Maker,
            Some(OrderType::Market) => FeeTier::Taker,
            None => fallback,
        }
    };

    let apply_exec_price =
        |raw_price: f64, side: TradeSide, is_entry: bool, tier: FeeTier| -> f64 {
            if tier == FeeTier::Maker || slippage_bps <= 0.0 {
                return raw_price;
            }
            let dir = if (side == TradeSide::Long && is_entry)
                || (side == TradeSide::Short && !is_entry)
            {
                1.0
            } else {
                -1.0
            };
            raw_price * (1.0 + dir * (slippage_bps / 10_000.0))
        };

    let compute_liq = |pos: &InternalPosition| -> Option<f64> {
        if !options.enable_liquidation || pos.leverage <= 1.0 || pos.notional_usd <= 0.0 {
            return None;
        }
        let dir = if pos.side == TradeSide::Long {
            1.0
        } else {
            -1.0
        };
        let eff_margin = pos.size_usd - pos.accrued_funding_usd;
        let px = pos.entry_price * (1.0 - dir * eff_margin / pos.notional_usd)
            / (1.0 - dir * maint_rate);
        if px.is_finite() && px > 0.0 {
            Some(px)
        } else {
            None
        }
    };

    let compute_stop = |pos: &InternalPosition| -> Option<(f64, TradeExitReason)> {
        let dir = if pos.side == TradeSide::Long {
            1.0
        } else {
            -1.0
        };
        let mut candidates: Vec<(f64, TradeExitReason)> = Vec::new();
        if let Some(p) = pos.stop_loss_price.filter(|x| x.is_finite() && *x > 0.0) {
            candidates.push((p, TradeExitReason::StopLoss));
        }
        if let Some(pct) = pos.stop_loss_pct.filter(|x| *x > 0.0) {
            let p = pos.entry_price - dir * pos.entry_price * pct / 100.0;
            if p > 0.0 {
                candidates.push((p, TradeExitReason::StopLoss));
            }
        }
        if pos.breakeven_active {
            let off = pos.breakeven_offset_pct.unwrap_or(0.0);
            let p = pos.entry_price * (1.0 + dir * (off / 100.0));
            if p > 0.0 {
                candidates.push((p, TradeExitReason::BreakevenStop));
            }
        }
        if pos.trailing_active {
            if let Some(tp) = pos.trailing_price.filter(|x| x.is_finite() && *x > 0.0) {
                candidates.push((tp, TradeExitReason::TrailingStop));
            }
        }
        if pos.side == TradeSide::Long {
            candidates
                .into_iter()
                .reduce(|a, b| if b.0 > a.0 { b } else { a })
        } else {
            candidates.into_iter().min_by(|a, b| a.0.total_cmp(&b.0))
        }
    };

    let compute_tp = |pos: &InternalPosition| -> Option<f64> {
        let dir = if pos.side == TradeSide::Long {
            1.0
        } else {
            -1.0
        };
        let mut candidates: Vec<f64> = Vec::new();
        if let Some(p) = pos.take_profit_price.filter(|x| x.is_finite() && *x > 0.0) {
            candidates.push(p);
        }
        if let Some(pct) = pos.take_profit_pct.filter(|x| *x > 0.0) {
            let p = pos.entry_price + dir * pos.entry_price * pct / 100.0;
            if p > 0.0 {
                candidates.push(p);
            }
        }
        if pos.side == TradeSide::Long {
            candidates.into_iter().min_by(|a, b| a.total_cmp(b))
        } else {
            candidates.into_iter().max_by(|a, b| a.total_cmp(b))
        }
    };

    let sync_derived = |pos: &mut InternalPosition, bar_atr: Option<f64>| {
        if pos.trailing_active {
            let is_long = pos.side == TradeSide::Long;
            let peak = if is_long {
                pos.high_water_price
            } else {
                pos.low_water_price
            };
            let d_pct = pos
                .trailing_stop_pct
                .filter(|x| *x > 0.0)
                .map(|pct| peak * pct / 100.0)
                .unwrap_or(f64::INFINITY);
            let d_atr = match (pos.trailing_stop_atr.filter(|x| *x > 0.0), bar_atr) {
                (Some(mult), Some(a)) if a > 0.0 => mult * a,
                _ => f64::INFINITY,
            };
            let dist = d_pct.min(d_atr);
            let price = peak + if is_long { -dist } else { dist };
            if price.is_finite() && price > 0.0 {
                pos.trailing_price = Some(match pos.trailing_price {
                    Some(prev) if is_long => prev.max(price),
                    Some(prev) => prev.min(price),
                    None => price,
                });
            }
        }
        pos.current_stop_price = compute_stop(pos).map(|(p, _)| p);
        pos.current_take_profit_price = match (compute_tp(pos), pos.targets.get(pos.next_target)) {
            (Some(px), Some(t)) if pos.side == TradeSide::Long => Some(px.min(t.level)),
            (Some(px), Some(t)) => Some(px.max(t.level)),
            (None, Some(t)) => Some(t.level),
            (px, None) => px,
        };
        pos.liquidation_price = compute_liq(pos);
        pos.remaining_pct = if pos.initial_size_usd > 0.0 {
            ((pos.size_usd / pos.initial_size_usd) * 100.0).clamp(0.0, 100.0)
        } else {
            0.0
        };
    };

    let accrue_funding =
        |pos: &mut InternalPosition, prev: &DataframeBar, bar: &DataframeBar| -> Result<()> {
            if funding_interval_ms <= 0 {
                return Ok(());
            }
            let count =
                bar.ts.div_euclid(funding_interval_ms) - prev.ts.div_euclid(funding_interval_ms);
            if count == 0
                || (options.funding_rate_column.is_none() && options.funding_rate_bps == 0.0)
            {
                return Ok(());
            }
            let on_boundary = bar.ts.rem_euclid(funding_interval_ms) == 0;
            if (options.funding_rate_column.is_some() || options.funding_price_column.is_some())
                && (!on_boundary || count != 1)
            {
                return Err(DefianceError::InvalidInput(
                    "Provide one row per UTC funding boundary when using settlement columns."
                        .to_string(),
                ));
            }
            let rate = if let Some(ref col) = options.funding_rate_column {
                let raw = read_bar_column(bar, col).ok_or_else(|| {
                    DefianceError::InvalidInput(format!("Missing funding rate at {}", bar.iso))
                })?;
                match options.funding_rate_unit {
                    FundingRateUnit::Bps => raw / 10_000.0,
                    FundingRateUnit::Pct => raw / 100.0,
                    FundingRateUnit::Decimal => raw,
                }
            } else {
                options.funding_rate_bps / 10_000.0
            };
            let current = if let Some(ref pcol) = options.funding_price_column {
                read_bar_column(bar, pcol).ok_or_else(|| {
                    DefianceError::InvalidInput(format!("Invalid funding price at {}", bar.iso))
                })?
            } else {
                bar.open
            };
            if !current.is_finite() || current <= 0.0 {
                return Err(DefianceError::InvalidInput(format!(
                    "Invalid funding price at {}",
                    bar.iso
                )));
            }
            let marks = if on_boundary {
                (count - 1) as f64 * prev.close + current
            } else {
                count as f64 * prev.close
            };
            let dir = if pos.side == TradeSide::Long {
                1.0
            } else {
                -1.0
            };
            pos.accrued_funding_usd += dir * (pos.notional_usd / pos.entry_price) * marks * rate;
            Ok(())
        };

    let mut cash = options.initial_cash;
    let mut position: Option<InternalPosition> = None;
    let mut pending_order: Option<SignalOrder> = None;
    let mut total_fees_usd = 0.0_f64;
    let mut total_funding_usd = 0.0_f64;
    let mut actual_sizing: Option<String> = None;
    let mut next_trade_id = 1_usize;
    let mut next_position_id = 1_usize;
    let mut trades: Vec<DataframeTrade> = Vec::new();
    let mut equity_curve: Vec<(String, f64)> = Vec::with_capacity(bars.len());
    let mut benchmark_curve: Vec<(String, f64)> = Vec::with_capacity(bars.len());
    let first_close = bars[0].close;

    macro_rules! reduce_position {
        ($bar:expr, $bar_idx:expr, $raw_px:expr, $frac:expr, $reason:expr, $tier:expr, $override_reason:expr) => {{
            if let Some(mut pos) = position.take() {
                let frac = ($frac as f64).clamp(0.0, 1.0);
                if frac > 1e-9 {
                    let is_full = frac >= 0.999999;
                    let actual_frac = if is_full { 1.0 } else { frac };
                    let exit_price = if $reason == TradeExitReason::Liquidation {
                        $raw_px
                    } else {
                        apply_exec_price($raw_px, pos.side, false, $tier)
                    };
                    let dir = if pos.side == TradeSide::Long {
                        1.0
                    } else {
                        -1.0
                    };
                    let closed_size = pos.size_usd * actual_frac;
                    let closed_notional = pos.notional_usd * actual_frac;
                    let closed_entry_fee = pos.remaining_entry_fee_usd * actual_frac;
                    let closed_funding = pos.accrued_funding_usd * actual_frac;
                    let closed_pct = if pos.initial_size_usd > 0.0 {
                        (closed_size / pos.initial_size_usd) * 100.0
                    } else {
                        100.0
                    };
                    let exit_fee =
                        closed_notional * (exit_price / pos.entry_price) * fee_rate_for($tier);
                    let net_pnl = if $reason == TradeExitReason::Liquidation {
                        -(closed_size + closed_entry_fee)
                    } else {
                        let gross_ret = ((exit_price - pos.entry_price) / pos.entry_price) * dir;
                        let gross_pnl = closed_notional * gross_ret;
                        let released =
                            (closed_size + gross_pnl - closed_funding - exit_fee).max(0.0);
                        cash += released;
                        released - closed_size - closed_entry_fee
                    };
                    total_fees_usd += exit_fee;
                    total_funding_usd += closed_funding;
                    let ret_pct = if closed_size > 0.0 {
                        (net_pnl / closed_size) * 100.0
                    } else {
                        0.0
                    };
                    if ![net_pnl, exit_price, closed_funding, exit_fee, ret_pct, cash]
                        .iter()
                        .all(|v| v.is_finite())
                    {
                        return Err(DefianceError::InvalidInput(format!(
                            "Dataframe arithmetic overflow at {}",
                            $bar.iso
                        )));
                    }
                    let trig: String = $override_reason
                        .or_else(|| pos.reason.clone())
                        .unwrap_or_else(|| strategy_title.clone());
                    trades.push(DataframeTrade {
                        id: next_trade_id,
                        position_id: pos.position_id,
                        side: pos.side,
                        is_partial: !is_full,
                        closed_pct,
                        entry_ts: pos.entry_ts,
                        entry_iso: pos.entry_iso.clone(),
                        exit_ts: $bar.ts,
                        exit_iso: $bar.iso.clone(),
                        entry_price: pos.entry_price,
                        exit_price,
                        size_usd: closed_size,
                        notional_usd: closed_notional,
                        leverage: pos.leverage,
                        pnl_usd: net_pnl,
                        return_pct: ret_pct,
                        fees_usd: closed_entry_fee + exit_fee,
                        funding_usd: closed_funding,
                        entry_fee_tier: pos.entry_fee_tier,
                        exit_fee_tier: $tier,
                        hold_bars: ($bar_idx.saturating_sub(pos.entry_index)).max(1),
                        exit_reason: $reason,
                        trigger_reason: trig,
                    });
                    next_trade_id += 1;
                    if !is_full {
                        pos.size_usd = (pos.size_usd - closed_size).max(0.0);
                        pos.notional_usd = (pos.notional_usd - closed_notional).max(0.0);
                        pos.remaining_entry_fee_usd =
                            (pos.remaining_entry_fee_usd - closed_entry_fee).max(0.0);
                        pos.accrued_funding_usd -= closed_funding;
                        pos.partial_exits_count += 1;
                        sync_derived(&mut pos, None);
                        position = Some(pos);
                    }
                } else {
                    position = Some(pos);
                }
            }
        }};
    }

    macro_rules! check_downside {
        ($bar:expr, $idx:expr, $at_open:expr) => {{
            if let Some(ref pos) = position {
                let dir = if pos.side == TradeSide::Long {
                    1.0
                } else {
                    -1.0
                };
                let price = if $at_open {
                    $bar.open
                } else if pos.side == TradeSide::Long {
                    $bar.low
                } else {
                    $bar.high
                };
                let liq = compute_liq(pos);
                let stop = compute_stop(pos);
                let liquidates = liq.map(|l| reached(dir * (l - price), l)).unwrap_or(false);
                if liquidates
                    && ($at_open || stop.is_none() || dir * (liq.unwrap() - stop.unwrap().0) >= 0.0)
                {
                    let fill_px = if $at_open { $bar.open } else { liq.unwrap() };
                    reduce_position!(
                        $bar,
                        $idx,
                        fill_px,
                        1.0,
                        TradeExitReason::Liquidation,
                        FeeTier::Taker,
                        None
                    );
                } else if let Some((stop_px, stop_reason)) = stop {
                    if reached(dir * (stop_px - price), stop_px) {
                        let fill_px = if $at_open { $bar.open } else { stop_px };
                        reduce_position!(
                            $bar,
                            $idx,
                            fill_px,
                            1.0,
                            stop_reason,
                            options.exit_fee_tier,
                            None
                        );
                    }
                }
            }
        }};
    }

    macro_rules! check_profits {
        ($bar:expr, $idx:expr, $at_open:expr) => {{
            while let Some(ref pos) = position {
                let dir = if pos.side == TradeSide::Long {
                    1.0
                } else {
                    -1.0
                };
                let price = if $at_open {
                    $bar.open
                } else if pos.side == TradeSide::Long {
                    $bar.high
                } else {
                    $bar.low
                };
                let full = compute_tp(pos);
                let target = pos.targets.get(pos.next_target).cloned();
                if let Some(full_px) = full {
                    if target
                        .as_ref()
                        .map(|t| dir * (full_px - t.level) < 0.0)
                        .unwrap_or(true)
                    {
                        if reached(dir * (price - full_px), full_px) {
                            let fill_px = if $at_open { $bar.open } else { full_px };
                            reduce_position!(
                                $bar,
                                $idx,
                                fill_px,
                                1.0,
                                TradeExitReason::TakeProfit,
                                default_tp_fee_tier,
                                None
                            );
                        }
                        break;
                    }
                }
                let Some(t) = target else {
                    break;
                };
                if !reached(dir * (price - t.level), t.level) {
                    break;
                }
                let frac = (t.close_pct / 100.0)
                    * if t.of_initial && pos.size_usd > 0.0 {
                        pos.initial_size_usd / pos.size_usd
                    } else {
                        1.0
                    };
                if let Some(ref mut p_mut) = position {
                    p_mut.next_target += 1;
                }
                let fill_px = if $at_open { $bar.open } else { t.level };
                let exit_reason = if frac >= 0.999999 {
                    TradeExitReason::TakeProfit
                } else {
                    TradeExitReason::PartialExit
                };
                let tier = t.fee_tier.unwrap_or(default_tp_fee_tier);
                let reason = t
                    .reason
                    .clone()
                    .unwrap_or_else(|| format!("TP{} hit", t.index + 1));
                reduce_position!($bar, $idx, fill_px, frac, exit_reason, tier, Some(reason));
                if let Some(ref mut p_mut) = position {
                    if t.move_stop_to_breakeven {
                        p_mut.breakeven_active = true;
                    }
                    if t.activate_trailing_stop {
                        p_mut.trailing_active = true;
                    }
                    let prev_atr = if $idx > 0 { atr_series[$idx - 1] } else { None };
                    sync_derived(p_mut, prev_atr);
                } else {
                    break;
                }
            }
        }};
    }

    let apply_update =
        |pos: &mut InternalPosition, order: &SignalOrder, bar_atr: Option<f64>| -> Result<()> {
            let dir = if pos.side == TradeSide::Long {
                1.0
            } else {
                -1.0
            };
            if bar_atr.is_none()
                && (order.stop_loss_atr.is_some()
                    || order.take_profit_atr.is_some()
                    || order.trailing_stop_atr.is_some())
            {
                return Err(DefianceError::InvalidInput(
                    "ATR required when updating an ATR-based exit.".to_string(),
                ));
            }
            if let Some(v) = order.stop_loss_price {
                pos.stop_loss_price = Some(v);
            }
            if let Some(v) = order.take_profit_price {
                pos.take_profit_price = Some(v);
            }
            if let Some(v) = order.stop_loss_pct {
                pos.stop_loss_pct = Some(v);
            }
            if let Some(v) = order.take_profit_pct {
                pos.take_profit_pct = Some(v);
            }
            if let (Some(m), Some(a)) = (order.stop_loss_atr, bar_atr) {
                pos.stop_loss_price = Some((pos.entry_price - dir * m * a).max(1e-9));
            }
            if let (Some(m), Some(a)) = (order.take_profit_atr, bar_atr) {
                pos.take_profit_price = Some((pos.entry_price + dir * m * a).max(1e-9));
            }
            if let Some(v) = order.trailing_stop_pct {
                pos.trailing_stop_pct = Some(v);
            }
            if let Some(v) = order.trailing_stop_atr {
                pos.trailing_stop_atr = Some(v);
            }
            if let Some(v) = order.trailing_activation_pct {
                pos.trailing_activation_pct = Some(v);
            }
            if (order.trailing_stop_pct.is_some() || order.trailing_stop_atr.is_some())
                && pos.trailing_activation_pct.unwrap_or(0.0) <= 0.0
                && !pos.wait_for_target
            {
                pos.trailing_active = true;
            }
            if let Some(v) = order.breakeven_trigger_pct {
                pos.breakeven_trigger_pct = Some(v);
            }
            if let Some(v) = order.breakeven_offset_pct {
                pos.breakeven_offset_pct = Some(v);
            }
            if order.move_stop_to_breakeven {
                pos.breakeven_active = true;
            }
            if let Some(v) = order.hold_bars {
                pos.hold_bars = Some(v);
            }
            sync_derived(pos, bar_atr);
            Ok(())
        };

    macro_rules! execute_order {
        ($bar:expr, $idx:expr, $exec_px:expr, $order:expr) => {{
            let decision = if options.fill_on == FillOn::NextOpen && $idx > 0 {
                $idx - 1
            } else {
                $idx
            };
            let decision_atr = atr_series[decision];
            match $order.side {
                SignalAction::Update => {
                    if let Some(ref mut p) = position {
                        apply_update(p, &$order, decision_atr)?;
                    }
                }
                SignalAction::Reduce => {
                    if let Some(ref p) = position {
                        let tier = resolve_fee_tier(&$order, options.exit_fee_tier);
                        let frac = if let Some(poi) = $order.pct_of_initial {
                            let target_sz = p.initial_size_usd * (poi.min(100.0) / 100.0);
                            if p.size_usd > 0.0 {
                                (target_sz / p.size_usd).min(1.0)
                            } else {
                                1.0
                            }
                        } else {
                            $order.pct.ok_or_else(||invalid("reduce pct"))? / 100.
                        };
                        let reason = if frac >= 0.999999 {
                            TradeExitReason::Signal
                        } else {
                            TradeExitReason::PartialExit
                        };
                        reduce_position!($bar, $idx, $exec_px, frac, reason, tier, $order.reason.clone());
                        if let Some(ref mut p_rem) = position {
                            apply_update(p_rem, &$order, decision_atr)?;
                        }
                    }
                }
                SignalAction::Close => {
                    let tier = resolve_fee_tier(&$order, options.exit_fee_tier);
                    reduce_position!($bar, $idx, $exec_px, 1.0, TradeExitReason::Signal, tier, None);
                }
                SignalAction::Long | SignalAction::Short => {
                    let side = if $order.side == SignalAction::Long {
                        TradeSide::Long
                    } else {
                        TradeSide::Short
                    };
                    let mut should_open = true;
                    if let Some(ref existing) = position {
                        if existing.side == side || !options.allow_flip {
                            should_open = false;
                        } else {
                            let tier = resolve_fee_tier(&$order, options.exit_fee_tier);
                            reduce_position!(
                                $bar,
                                $idx,
                                $exec_px,
                                1.0,
                                TradeExitReason::Flip,
                                tier,
                                None
                            );
                        }
                    }
                    if should_open && cash > 0.0 {
                        let lev = match ($order.leverage, options.leverage_column.as_deref()) {
                            (Some(v),_)=>Some(v),
                            (None,Some(c))=>read_bar_column(&bars[decision],c),
                            (None,None)=>Some(options.leverage),
                        }.filter(|v|(0.1..=200.).contains(v)).ok_or_else(||DefianceError::InvalidInput(format!(
                                "Expected leverage between 0.1 and 200 on the signal row at {}", bars[decision].iso
                        )))?;
                        let entry_tier = resolve_fee_tier(&$order, options.entry_fee_tier);
                        let entry_fee_rate = fee_rate_for(entry_tier);
                        let entry_price = apply_exec_price($exec_px, side, true, entry_tier);
                        let req_usd = $order.size_usd.or_else(|| {
                            if $order.size_pct.is_none() {
                                options.size_usd
                            } else {
                                None
                            }
                        });
                        let allocated = match req_usd {
                            Some(usd) => cash.min(usd),
                            None => {
                                let sp = $order.size_pct.unwrap_or(options.size_pct);
                                cash * (sp / 100.0)
                            }
                        };
                        if allocated > 0.0 {
                            let label=if req_usd.is_some(){format!("{allocated} USD")} else {format!("{}%", $order.size_pct.unwrap_or(options.size_pct))};
                            if actual_sizing.as_ref().is_some_and(|s|s!=&label) {actual_sizing=Some("variable".into());}
                            else {actual_sizing=Some(label);}
                            let size_usd = allocated / (1.0 + lev * entry_fee_rate);
                            let notional_usd = size_usd * lev;
                            if !(notional_usd.is_finite() && notional_usd > 0.0 && entry_price.is_finite() && entry_price > 0.0) {
                                return Err(DefianceError::InvalidInput(format!("Invalid entry price or notional at {}", $bar.iso)));
                            }
                            let entry_fee = allocated - size_usd;
                            cash = (cash - allocated).max(0.0);
                            total_fees_usd += entry_fee;

                            let dir = if side == TradeSide::Long { 1.0 } else { -1.0 };
                            let sl_atr = $order.stop_loss_atr.or(options.stop_loss_atr);
                            let tp_atr = $order.take_profit_atr.or(options.take_profit_atr);
                            let trailing_stop_pct =
                                $order.trailing_stop_pct.or(options.trailing_stop_pct);
                            let trailing_stop_atr =
                                $order.trailing_stop_atr.or(options.trailing_stop_atr);
                            let trailing_activation_pct = $order
                                .trailing_activation_pct
                                .or(options.trailing_activation_pct);
                            let raw_targets = $order
                                .take_profit_targets
                                .clone()
                                .or_else(|| options.take_profit_targets.clone())
                                .unwrap_or_default();
                            let wait_for_target =
                                raw_targets.iter().any(|t| t.activate_trailing_stop);

                            if decision_atr.is_none()
                                && (sl_atr.is_some()
                                    || tp_atr.is_some()
                                    || trailing_stop_atr.is_some()
                                    || raw_targets.iter().any(|t| t.atr_multiple.is_some()))
                            {
                                return Err(DefianceError::InvalidInput(
                                    "ATR required at signal time. Supply warmup bars or wait for ctx.atr."
                                        .to_string(),
                                ));
                            }

                            let init_sl = $order.stop_loss_price.or_else(|| {
                                match (sl_atr.filter(|x| *x > 0.0), decision_atr) {
                                    (Some(m), Some(a)) => {
                                        Some((entry_price - dir * m * a).max(1e-9))
                                    }
                                    _ => None,
                                }
                            });
                            let init_tp = $order.take_profit_price.or_else(|| {
                                match (tp_atr.filter(|x| *x > 0.0), decision_atr) {
                                    (Some(m), Some(a)) => {
                                        Some((entry_price + dir * m * a).max(1e-9))
                                    }
                                    _ => None,
                                }
                            });

                            let mut targets = Vec::with_capacity(raw_targets.len());
                            for (index, t) in raw_targets.into_iter().enumerate() {
                                let level = if let Some(px) = t.price {
                                    px
                                } else if let Some(mult) = t.atr_multiple {
                                    entry_price + dir * mult * decision_atr.unwrap()
                                } else if let Some(pct) = t.profit_pct {
                                    entry_price + dir * entry_price * pct / 100.0
                                } else {
                                    return Err(DefianceError::InvalidInput(
                                        "Take-profit target requires profit_pct, price, or atr_multiple."
                                            .to_string(),
                                    ));
                                };
                                if !level.is_finite()
                                    || level <= 0.0
                                    || dir * (level - entry_price) <= 0.0
                                {
                                    return Err(DefianceError::InvalidInput(
                                        "Take-profit targets must be on the profitable side of the entry price."
                                            .to_string(),
                                    ));
                                }
                                targets.push(ResolvedTarget {
                                    level,
                                    index,
                                    close_pct: t.close_pct,
                                    of_initial: t.of_initial,
                                    move_stop_to_breakeven: t.move_stop_to_breakeven,
                                    activate_trailing_stop: t.activate_trailing_stop,
                                    fee_tier: t.fee_tier,
                                    reason: t.reason,
                                });
                            }
                            targets.sort_by(|a, b| (dir * (a.level - b.level)).total_cmp(&0.0));

                            let has_trailing = trailing_stop_pct.unwrap_or(0.0) > 0.0
                                || trailing_stop_atr.unwrap_or(0.0) > 0.0;
                            let mut pos = InternalPosition {
                                position_id: next_position_id,
                                side,
                                entry_ts: $bar.ts,
                                entry_iso: $bar.iso.clone(),
                                entry_index: $idx,
                                entry_price,
                                size_usd,
                                initial_size_usd: size_usd,
                                notional_usd,
                                initial_notional_usd: notional_usd,
                                remaining_pct: 100.0,
                                leverage: lev,
                                entry_fee_tier: entry_tier,
                                remaining_entry_fee_usd: entry_fee,
                                high_water_price: entry_price,
                                low_water_price: entry_price,
                                trailing_price: None,
                                current_stop_price: None,
                                current_take_profit_price: None,
                                liquidation_price: None,
                                breakeven_active: false,
                                trailing_active: has_trailing
                                    && trailing_activation_pct.unwrap_or(0.0) <= 0.0
                                    && !wait_for_target,
                                wait_for_target,
                                accrued_funding_usd: 0.0,
                                partial_exits_count: 0,
                                take_profit_pct: $order.take_profit_pct.or(options.take_profit_pct),
                                stop_loss_pct: $order.stop_loss_pct.or(options.stop_loss_pct),
                                stop_loss_price: init_sl,
                                take_profit_price: init_tp,
                                trailing_stop_pct,
                                trailing_stop_atr,
                                trailing_activation_pct,
                                breakeven_trigger_pct: $order
                                    .breakeven_trigger_pct
                                    .or(options.breakeven_trigger_pct),
                                breakeven_offset_pct: $order
                                    .breakeven_offset_pct
                                    .or(options.breakeven_offset_pct),
                                hold_bars: $order.hold_bars.or(options.hold_bars),
                                reason: $order.reason,
                                targets,
                                next_target: 0,
                            };
                            next_position_id += 1;
                            sync_derived(&mut pos, decision_atr);
                            position = Some(pos);
                        }
                    }
                }
            }
        }};
    }

    for i in 0..bars.len() {
        let bar = &bars[i];
        let bar_atr = atr_series[i];

        if position.is_some() && i > 0 {
            if let Some(ref mut carried) = position {
                accrue_funding(carried, &bars[i - 1], bar)?;
                sync_derived(carried, None);
            }
            check_downside!(bar, i, true);
            let should_hold_exit = position
                .as_ref()
                .and_then(|p| {
                    if options.fill_on == FillOn::NextOpen {
                        p.hold_bars.map(|hb| i.saturating_sub(p.entry_index) >= hb)
                    } else {
                        None
                    }
                })
                .unwrap_or(false);
            if should_hold_exit {
                reduce_position!(
                    bar,
                    i,
                    bar.open,
                    1.0,
                    TradeExitReason::HoldLimit,
                    options.exit_fee_tier,
                    None
                );
            }
        }

        if let Some(order) = pending_order.take() {
            execute_order!(bar, i, bar.open, order);
            check_downside!(bar, i, true);
        }

        // Open observed first; unknown intrabar ordering assumes adverse first.
        check_profits!(bar, i, true);
        check_downside!(bar, i, false);
        check_profits!(bar, i, false);

        let close_hold_exit = position
            .as_ref()
            .and_then(|p| {
                if options.fill_on == FillOn::Close {
                    p.hold_bars.map(|hb| i.saturating_sub(p.entry_index) >= hb)
                } else {
                    None
                }
            })
            .unwrap_or(false);
        if close_hold_exit {
            reduce_position!(
                bar,
                i,
                bar.close,
                1.0,
                TradeExitReason::HoldLimit,
                options.exit_fee_tier,
                None
            );
        } else if let Some(ref mut p) = position {
            p.high_water_price = p.high_water_price.max(bar.high);
            p.low_water_price = p.low_water_price.min(bar.low);
            let best = if p.side == TradeSide::Long {
                p.high_water_price
            } else {
                p.low_water_price
            };
            let move_pct = ((best - p.entry_price).abs() / p.entry_price) * 100.0;
            if let Some(trig) = p.breakeven_trigger_pct.filter(|x| *x > 0.0) {
                if reached(move_pct - trig, trig) {
                    p.breakeven_active = true;
                }
            }
            if let Some(act) = p.trailing_activation_pct.filter(|x| *x > 0.0) {
                if reached(move_pct - act, act) {
                    p.trailing_active = true;
                }
            }
            sync_derived(p, bar_atr);
        }

        // Evaluate strategy causally on bar `i`.
        let cur_snap = position.as_ref().map(InternalPosition::snapshot);
        let mark_eq = |price: f64, pos: &Option<InternalPosition>, cash_val: f64| -> f64 {
            match pos {
                None => cash_val,
                Some(p) => {
                    let dir = if p.side == TradeSide::Long { 1.0 } else { -1.0 };
                    let unreal = p.notional_usd * (((price - p.entry_price) / p.entry_price) * dir);
                    (cash_val + (p.size_usd + unreal - p.accrued_funding_usd).max(0.0)).max(0.0)
                }
            }
        };
        let cur_equity = mark_eq(bar.close, &position, cash);
        let (price_move_pct, unrealized_pct) = match &position {
            Some(p) => {
                let dir = if p.side == TradeSide::Long { 1.0 } else { -1.0 };
                let mv = ((bar.close - p.entry_price) / p.entry_price) * dir * 100.0;
                (mv, mv * p.leverage)
            }
            None => (0.0, 0.0),
        };
        let prev_bar = if i > 0 { Some(&bars[i - 1]) } else { None };
        let signal = if let Some(ref cb) = options.strategy {
            let ctx = StrategyContext {
                index: i,
                history: &bars[..=i],
                prev_bar,
                bars_in_position: position.as_ref().map_or(0, |p| i - p.entry_index),
                position: cur_snap.as_ref(),
                cash,
                equity: cur_equity,
                price_move_pct,
                unrealized_pct,
                atr: bar_atr,
            };
            cb(bar, &ctx)
        } else if let Some(ref col) = options.signal_column {
            eval_signal_column(bar, col)?
        } else if let Some(ref rule) = options.rule {
            let matches = |column: &str, op: RuleOperator, threshold: f64| {
                let previous = prev_bar.and_then(|pb| read_bar_column(pb, column));
                read_bar_column(bar, column)
                    .is_some_and(|current| eval_rule(op, current, previous, threshold))
            };
            if position.is_none() && matches(&rule.column, rule.operator, rule.threshold) {
                let order = match rule.side {
                    TradeSide::Long => SignalOrder::long(),
                    TradeSide::Short => SignalOrder::short(),
                };
                Some(order.reason(format!(
                    "{} {:?} {}",
                    rule.column, rule.operator, rule.threshold
                )))
            } else if position.is_some() {
                rule.exit_operator
                    .zip(rule.exit_threshold)
                    .and_then(|(op, threshold)| {
                        let column = rule.exit_column.as_ref().unwrap_or(&rule.column);
                        matches(column, op, threshold).then(|| {
                            SignalOrder::close().reason(format!("{column} {op:?} {threshold}"))
                        })
                    })
            } else {
                None
            }
        } else {
            None
        };

        if let Some(sig) = signal {
            if options.strategy.is_some() {
                sig.validate()?;
            }
            if sig.side == SignalAction::Update {
                if let Some(ref mut p) = position {
                    apply_update(p, &sig, bar_atr)?;
                }
            } else if options.fill_on == FillOn::Close {
                execute_order!(bar, i, bar.close, sig);
            } else if i + 1 < bars.len() {
                let is_entry = matches!(sig.side, SignalAction::Long | SignalAction::Short);
                let skip = is_entry
                    && position
                        .as_ref()
                        .map(|p| {
                            let same = (p.side == TradeSide::Long
                                && sig.side == SignalAction::Long)
                                || (p.side == TradeSide::Short && sig.side == SignalAction::Short);
                            same || !options.allow_flip
                        })
                        .unwrap_or(false);
                if !skip {
                    pending_order = Some(sig);
                }
            }
        }

        let close_eq = mark_eq(bar.close, &position, cash);
        let bench_eq = options.initial_cash * (bar.close / first_close);
        if !close_eq.is_finite()
            || !bench_eq.is_finite()
            || !(total_fees_usd + total_funding_usd).is_finite()
        {
            return Err(DefianceError::InvalidInput(format!(
                "Dataframe arithmetic overflow at {}",
                bar.iso
            )));
        }
        equity_curve.push((bar.iso.clone(), close_eq));
        benchmark_curve.push((bar.iso.clone(), bench_eq));
    }

    #[allow(unused_assignments)]
    if position.is_some() {
        let last_idx = bars.len() - 1;
        let last_bar = &bars[last_idx];
        reduce_position!(
            last_bar,
            last_idx,
            last_bar.close,
            1.0,
            TradeExitReason::EndOfData,
            options.exit_fee_tier,
            None
        );
        if let Some(last_eq) = equity_curve.last_mut() {
            last_eq.1 = cash;
        }
    }

    let end_equity = equity_curve
        .last()
        .map(|(_, v)| *v)
        .unwrap_or(options.initial_cash);
    let pnl_usd = end_equity - options.initial_cash;
    let return_pct = (pnl_usd / options.initial_cash) * 100.0;
    let buy_hold_equity = benchmark_curve.last().unwrap().1;
    let buy_hold_pct = (buy_hold_equity - options.initial_cash) / options.initial_cash * 100.0;
    let alpha_pct = return_pct - buy_hold_pct;
    let mut peak = options.initial_cash;
    let mut max_dd = 0.0_f64;
    let mut drawdown_curve = Vec::with_capacity(equity_curve.len());
    for (iso, eq) in &equity_curve {
        peak = peak.max(*eq);
        let dd = ((peak - *eq) / peak) * 100.0;
        max_dd = max_dd.max(dd);
        drawdown_curve.push((iso.clone(), dd));
    }

    let (sharpe, sortino) = compute_sharpe_and_sortino(&equity_curve, bars_per_year);
    let span_years =
        ((bars.last().unwrap().ts - bars[0].ts) as f64 / (365.25 * 86_400_000.0)).max(1.0 / 365.0);
    let annual_return = if span_years >= 0.25 && end_equity > 0.0 {
        ((end_equity / options.initial_cash).powf(1.0 / span_years) - 1.0) * 100.0
    } else {
        return_pct / span_years
    };
    let calmar = (max_dd > 0.01)
        .then(|| annual_return / max_dd)
        .filter(|r| r.is_finite());

    let closed_trades = trades.len();
    let wins: Vec<&DataframeTrade> = trades.iter().filter(|t| t.pnl_usd > 0.0).collect();
    let losses: Vec<&DataframeTrade> = trades.iter().filter(|t| t.pnl_usd <= 0.0).collect();
    let gross_profit: f64 = wins.iter().map(|t| t.pnl_usd).sum();
    let gross_loss: f64 = losses.iter().map(|t| t.pnl_usd.abs()).sum();
    let profit_factor = if gross_loss > 0.0 {
        Some(gross_profit / gross_loss)
    } else {
        None
    };
    let win_rate_pct = if closed_trades > 0 {
        Some((wins.len() as f64 / closed_trades as f64) * 100.0)
    } else {
        None
    };

    let mut pos_pnl: BTreeMap<usize, f64> = BTreeMap::new();
    let mut pos_lev: BTreeMap<usize, f64> = BTreeMap::new();
    for t in &trades {
        *pos_pnl.entry(t.position_id).or_insert(0.0) += t.pnl_usd;
        pos_lev.entry(t.position_id).or_insert(t.leverage);
    }
    let completed_positions = pos_pnl.len();
    let position_win_rate_pct = if completed_positions > 0 {
        let pos_wins = pos_pnl.values().filter(|&&p| p > 0.0).count();
        Some((pos_wins as f64 / completed_positions as f64) * 100.0)
    } else {
        None
    };
    let partial_exits = trades.iter().filter(|t| t.is_partial).count();
    let liquidations = trades
        .iter()
        .filter(|t| t.exit_reason == TradeExitReason::Liquidation)
        .count();
    let avg_leverage =
        (!pos_lev.is_empty()).then(|| pos_lev.values().sum::<f64>() / pos_lev.len() as f64);
    let max_leverage = pos_lev.values().copied().reduce(f64::max);
    let mean_return = |fills: &[&DataframeTrade]| {
        (!fills.is_empty())
            .then(|| fills.iter().map(|t| t.return_pct).sum::<f64>() / fills.len() as f64)
    };
    let avg_win_pct = mean_return(&wins);
    let avg_loss_pct = mean_return(&losses);
    let avg_hold_bars = (closed_trades > 0)
        .then(|| trades.iter().map(|t| t.hold_bars as f64).sum::<f64>() / closed_trades as f64);

    // Walk-forward folds
    let requested_folds =
        options
            .walk_forward_folds
            .unwrap_or(if bars.len() >= 40 { 4 } else { 0 });
    let mut walk_forward_folds = Vec::new();
    if requested_folds >= 2 && requested_folds <= bars.len() / 4 {
        let fold_size = bars.len() / requested_folds;
        for f in 0..requested_folds {
            let start_idx = f * fold_size;
            let end_idx = if f + 1 == requested_folds {
                bars.len() - 1
            } else {
                (f + 1) * fold_size - 1
            };
            let eq_start = if start_idx > 0 {
                equity_curve[start_idx - 1].1
            } else {
                options.initial_cash
            };
            let eq_end = equity_curve[end_idx].1;
            let bh_start = if start_idx > 0 {
                benchmark_curve[start_idx - 1].1
            } else {
                options.initial_cash
            };
            let bh_end = benchmark_curve[end_idx].1;
            let mut f_peak = eq_start;
            let mut f_dd = 0.0_f64;
            for (_, v) in &equity_curve[start_idx..=end_idx] {
                if *v > f_peak {
                    f_peak = *v;
                }
                if f_peak > 0.0 {
                    f_dd = f_dd.max(((f_peak - *v) / f_peak) * 100.0);
                }
            }
            let slice_start = start_idx.saturating_sub(1);
            let (f_sharpe, _) =
                compute_sharpe_and_sortino(&equity_curve[slice_start..=end_idx], bars_per_year);
            let from_ts = bars[start_idx].ts;
            let to_ts = bars[end_idx].ts;
            let f_trades: Vec<&DataframeTrade> = trades
                .iter()
                .filter(|t| t.exit_ts >= from_ts && t.exit_ts <= to_ts)
                .collect();
            let f_wr = if !f_trades.is_empty() {
                Some(
                    (f_trades.iter().filter(|t| t.pnl_usd > 0.0).count() as f64
                        / f_trades.len() as f64)
                        * 100.0,
                )
            } else {
                None
            };
            walk_forward_folds.push(WalkForwardFold {
                fold: f + 1,
                from_iso: bars[start_idx].iso.clone(),
                to_iso: bars[end_idx].iso.clone(),
                bars: end_idx - start_idx + 1,
                return_pct: if eq_start > 0.0 {
                    ((eq_end - eq_start) / eq_start) * 100.0
                } else {
                    0.0
                },
                buy_hold_pct: if bh_start > 0.0 {
                    ((bh_end - bh_start) / bh_start) * 100.0
                } else {
                    0.0
                },
                max_drawdown_pct: f_dd,
                sharpe: f_sharpe,
                trades: f_trades.len(),
                win_rate: f_wr,
                win_rate_pct: f_wr,
            });
        }
    }

    let pair = options.pair.trim().to_string();
    let name = options
        .name
        .unwrap_or_else(|| format!("{pair} Custom Strategy"));
    let effective_leverage = avg_leverage.unwrap_or(options.leverage);
    let sizing = actual_sizing.unwrap_or_else(|| {
        options
            .size_usd
            .map_or_else(|| format!("{}%", options.size_pct), |v| format!("{v} USD"))
    });
    let fee_text = if maker_fee_bps == taker_fee_bps {
        format!("{taker_fee_bps} bps")
    } else {
        format!("{maker_fee_bps}/{taker_fee_bps} bps maker/taker")
    };
    let description = options.description.unwrap_or_else(|| {
        format!(
            "Backtests {pair} on {} {interval} bars with {effective_leverage:.1}x leverage and {fee_text} fees.",
            bars.len()
        )
    });
    let venue = options.venue.unwrap_or_else(|| "Custom Feed".to_string());
    let flow_summary = FlowBlockSummary {
        data_title: pair.clone(),
        data_subtitle: format!("{} bars, {interval}", bars.len()),
        strategy_title,
        strategy_subtitle,
        order_title: format!("Trade {pair}"),
        order_subtitle: format!("{sizing} at {effective_leverage:.1}x"),
    };

    let stats = DataframeBacktestStats {
        initial_cash: options.initial_cash,
        end_equity,
        pnl_usd,
        return_pct,
        buy_hold_pct,
        alpha_pct,
        buy_hold_equity,
        wins: wins.len(),
        losses: losses.len(),
        max_drawdown_pct: max_dd,
        sharpe,
        sortino,
        calmar,
        profit_factor,
        win_rate: win_rate_pct,
        win_rate_pct,
        position_win_rate_pct,
        closed_trades,
        completed_positions,
        partial_exits,
        liquidations,
        avg_leverage,
        max_leverage,
        avg_win_pct,
        avg_loss_pct,
        avg_hold_bars,
        total_fees_usd,
        total_funding_usd,
        bars: bars.len(),
        from_iso: bars.first().unwrap().iso.clone(),
        to_iso: bars.last().unwrap().iso.clone(),
    };

    Ok(DataframeBacktestResult {
        pair,
        name,
        description,
        interval,
        venue,
        fee_bps: taker_fee_bps,
        maker_fee_bps,
        taker_fee_bps,
        slippage_bps,
        funding_rate_bps: options.funding_rate_bps,
        funding_rate_unit: options
            .funding_rate_column
            .as_ref()
            .map(|_| options.funding_rate_unit),
        funding_rate_column: options.funding_rate_column,
        funding_price_column: options.funding_price_column,
        leverage: options.leverage,
        leverage_column: options.leverage_column,
        fill_on: options.fill_on,
        funding_interval_hours: options.funding_interval_hours,
        drawdown_curve,
        stats,
        bars,
        trades,
        equity_curve,
        benchmark_curve,
        walk_forward_folds,
        flow_summary,
        compiled_prompt,
    })
}
