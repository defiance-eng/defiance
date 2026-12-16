use crate::error::{DefianceError, Result};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum LiveActionParams {
    #[serde(rename_all = "camelCase")]
    ExecuteLive {
        venue: String,
        instrument: String,
        side: String,
        notional_usd: f64,
        #[serde(skip_serializing_if = "Option::is_none")]
        limit_price: Option<f64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        tif: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        reduce_only: Option<bool>,
        #[serde(skip_serializing_if = "Option::is_none")]
        max_notional_usd: Option<f64>,
    },
    #[serde(rename_all = "camelCase")]
    ClosePosition {
        venue: String,
        instrument: String,
        side: String,
        notional_usd: f64,
        #[serde(skip_serializing_if = "Option::is_none")]
        close_fraction: Option<f64>,
    },
    #[serde(rename_all = "camelCase")]
    CancelLive {
        venue: String,
        instrument: String,
        order_id: String,
    },
    #[serde(rename_all = "camelCase")]
    RouteAgentCapital {
        venue: String,
        amount_units: String,
    },
}

fn is_external_venue(v: &str) -> bool {
    matches!(v, "hyperliquid" | "lighter" | "polymarket")
}

fn is_positive(v: f64) -> bool {
    v.is_finite() && v > 0.0
}

/// Validate live Studio action parameters locally before requesting a confirmation preview.
pub fn check_live_action(params: &LiveActionParams) -> Vec<String> {
    let mut problems = Vec::new();
    match params {
        LiveActionParams::ExecuteLive {
            venue,
            instrument,
            side,
            notional_usd,
            limit_price,
            max_notional_usd,
            ..
        } => {
            if !(is_external_venue(venue) || venue == "defiance" || venue == "auto") {
                problems.push("venue must be a live venue or 'auto'".to_string());
            }
            if instrument.trim().is_empty() {
                problems.push("instrument is required, for example 'BTC'".to_string());
            }
            if side != "buy" && side != "sell" {
                problems.push("side must be 'buy' or 'sell'".to_string());
            }
            if !is_positive(*notional_usd) {
                problems.push("notionalUsd must be a positive number of US dollars".to_string());
            }
            if let Some(lp) = limit_price {
                if !is_positive(*lp) {
                    problems.push("limitPrice must be positive".to_string());
                }
            }
            if let Some(mn) = max_notional_usd {
                if !is_positive(*mn) {
                    problems.push("maxNotionalUsd must be positive".to_string());
                }
            }
        }
        LiveActionParams::ClosePosition {
            venue,
            instrument,
            side,
            notional_usd,
            close_fraction,
        } => {
            if !is_external_venue(venue) {
                problems.push(
                    "venue must be hyperliquid, lighter or polymarket (Defiance positions close from their run)".to_string(),
                );
            }
            if instrument.trim().is_empty() {
                problems.push("instrument is required".to_string());
            }
            if side != "long" && side != "short" {
                problems.push(
                    "side is the open position: 'long' or 'short', not 'buy' or 'sell'".to_string(),
                );
            }
            if !is_positive(*notional_usd) {
                problems.push("notionalUsd must be the position's size in US dollars".to_string());
            }
            if let Some(cf) = close_fraction {
                if !cf.is_finite() || *cf < 0.1 || *cf > 1.0 {
                    problems.push(
                        "closeFraction must be from 0.1 to 1; omit it for a full close".to_string(),
                    );
                }
            }
        }
        LiveActionParams::CancelLive {
            venue,
            instrument,
            order_id,
        } => {
            if !is_external_venue(venue) {
                problems.push("venue must be hyperliquid, lighter or polymarket".to_string());
            }
            if instrument.trim().is_empty() {
                problems.push(
                    "instrument is required: the venue finds the order's market by it".to_string(),
                );
            }
            if order_id.trim().is_empty() {
                problems.push(
                    "orderId must be a string; write numeric order IDs as strings".to_string(),
                );
            }
        }
        LiveActionParams::RouteAgentCapital {
            venue,
            amount_units,
        } => {
            if !is_external_venue(venue) {
                problems.push("venue must be hyperliquid, lighter or polymarket".to_string());
            }
            let valid_units = !amount_units.is_empty()
                && !amount_units.starts_with('0')
                && amount_units.len() >= 7
                && amount_units.len() <= 14
                && amount_units.bytes().all(|b| b.is_ascii_digit())
                && amount_units
                    .parse::<u128>()
                    .map(|v| v <= 1_000_000_000_000)
                    .unwrap_or(false);
            if !valid_units {
                problems.push(
                    "amountUnits must be USDC with 6 decimals as an integer string from $1 to $1,000,000: parse_usdc_units(\"12\") gives '12000000'".to_string(),
                );
            }
        }
    }
    problems
}

/// Validate and serialize a live action body for `POST /api/dee/strategies/`.
pub fn live_action_body(params: &LiveActionParams) -> Result<serde_json::Value> {
    let problems = check_live_action(params);
    if !problems.is_empty() {
        return Err(DefianceError::InvalidInput(format!(
            "Invalid live action: {}",
            problems.join("; ")
        )));
    }
    Ok(serde_json::to_value(params)?)
}
