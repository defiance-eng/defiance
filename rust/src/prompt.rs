use crate::dataframe::{
    BacktestOptions, DataframeBar, FeeTier, OrderType, RuleOperator, SignalAction, SignalOrder,
    StrategyContext, TakeProfitTarget, TradeSide,
};
use crate::error::{DefianceError, Result};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};

/// Single causal predicate compiled from a natural-language prompt.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PromptCondition {
    pub observable: String,
    pub operator: RuleOperator,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub threshold: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rhs_observable: Option<String>,
}

/// Logical entry rule compiled from a prompt (supports multi-clause AND / OR plus dual Long/Short).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PromptEntryRule {
    pub side: TradeSide,
    pub match_all: bool,
    pub conditions: Vec<PromptCondition>,
}

/// Transparent structured plan compiled from a natural-language strategy prompt against a dataframe.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompiledPromptPlan {
    pub prompt: String,
    pub summary: String,
    pub entry_rules: Vec<PromptEntryRule>,
    pub exit_conditions: Vec<PromptCondition>,
    #[serde(default = "default_match_all")]
    pub exit_match_all: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub signal_column: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub leverage: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub leverage_column: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size_pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size_usd: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fee_bps: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub maker_fee_bps: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub taker_fee_bps: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub slippage_bps: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub funding_rate_bps: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub funding_rate_column: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub funding_interval_hours: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stop_loss_pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stop_loss_atr: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub take_profit_pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub take_profit_atr: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trailing_stop_pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trailing_stop_atr: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub breakeven_trigger_pct: Option<f64>,
    pub take_profit_targets: Vec<TakeProfitTarget>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hold_bars: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub entry_order_type: Option<OrderType>,
    pub derived_columns: Vec<String>,
}

fn default_match_all() -> bool {
    true
}

fn norm_key(s: &str) -> String {
    s.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

fn extract_number_at(s: &str) -> Option<(f64, usize)> {
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    let start = i;
    if i < bytes.len() && (bytes[i] == b'+' || bytes[i] == b'-') {
        i += 1;
    }
    let mut has_digit = false;
    let mut has_dot = false;
    while i < bytes.len() {
        let b = bytes[i];
        if b.is_ascii_digit() {
            has_digit = true;
            i += 1;
        } else if b == b'.' && !has_dot {
            has_dot = true;
            i += 1;
        } else if b == b','
            && has_digit
            && !has_dot
            && i + 1 < bytes.len()
            && bytes[i + 1].is_ascii_digit()
        {
            i += 1;
        } else {
            break;
        }
    }
    if !has_digit {
        return None;
    }
    let cleaned = s[start..i].replace(',', "");
    let val = cleaned.parse::<f64>().ok()?;
    if val.is_finite() {
        Some((val, i))
    } else {
        None
    }
}

fn extract_number_before(prefix: &str) -> Option<f64> {
    let trimmed = prefix.trim_end();
    if trimmed.is_empty() {
        return None;
    }
    let bytes = trimmed.as_bytes();
    let mut i = bytes.len();
    while i > 0 {
        let b = bytes[i - 1];
        if b.is_ascii_digit() || b == b'.' || b == b',' || b == b'-' || b == b'+' {
            i -= 1;
        } else {
            break;
        }
    }
    if i == bytes.len() {
        return None;
    }
    let token = trimmed[i..].replace(',', "");
    token.parse::<f64>().ok().filter(|v| v.is_finite())
}

fn median_bar_ms(bars: &[DataframeBar]) -> i64 {
    let mut diffs: Vec<i64> = bars.windows(2).map(|w| w[1].ts - w[0].ts).collect();
    diffs.sort_unstable();
    *diffs.get(diffs.len() / 2).unwrap_or(&3_600_000).max(&1000)
}

fn available_columns(bars: &[DataframeBar]) -> Vec<String> {
    let mut cols: Vec<String> = vec![
        "open".into(),
        "high".into(),
        "low".into(),
        "close".into(),
        "volume".into(),
    ];
    let mut seen: BTreeMap<String, ()> = BTreeMap::new();
    for bar in bars {
        for key in bar.features.keys() {
            if !seen.contains_key(key) {
                seen.insert(key.clone(), ());
            }
        }
    }
    cols.extend(seen.into_keys());
    cols
}

fn match_column_name(token: &str, columns: &[String]) -> Option<String> {
    let raw = token
        .trim()
        .trim_matches(|c: char| matches!(c, '(' | ')' | ',' | '.' | ';'));
    if raw.is_empty() {
        return None;
    }
    let lower = raw.to_ascii_lowercase();
    if lower == "price" {
        return Some("close".to_string());
    }
    if let Some(exact) = columns.iter().find(|c| c.as_str() == raw) {
        return Some(exact.clone());
    }
    let target = norm_key(raw);
    let mut matches = columns
        .iter()
        .filter(|c| !target.is_empty() && norm_key(c) == target);
    let first = matches.next()?;
    matches.next().is_none().then(|| first.clone())
}

fn parse_derived_observable(raw: &str, columns: &[String]) -> Option<String> {
    let t = raw.trim().to_ascii_lowercase();
    let parse_window = |prefix: &str, default_n: usize| -> Option<usize> {
        let rest = t.strip_prefix(prefix)?.trim();
        if rest.is_empty() {
            return Some(default_n);
        }
        if let Some(inner) = rest.strip_prefix('(').and_then(|s| s.strip_suffix(')')) {
            return inner
                .trim()
                .parse::<usize>()
                .ok()
                .filter(|n| *n >= 1 && *n <= 500);
        }
        rest.trim_start_matches('_')
            .parse::<usize>()
            .ok()
            .filter(|n| *n >= 1 && *n <= 500)
    };

    // Prefer an explicit user column if exact match exists
    if let Some(col) = columns.iter().find(|c| c.eq_ignore_ascii_case(raw.trim())) {
        return Some(col.clone());
    }
    if let Some(n) = parse_window("rsi", 14) {
        return Some(format!("__rsi_{n}"));
    }
    if let Some(n) = parse_window("sma", 20) {
        return Some(format!("__sma_{n}"));
    }
    if let Some(n) = parse_window("ema", 20) {
        return Some(format!("__ema_{n}"));
    }
    if let Some(n) = parse_window("ret", 1)
        .or_else(|| parse_window("return", 1))
        .or_else(|| parse_window("mom", 1))
    {
        return Some(format!("__ret_{n}"));
    }
    if let Some(n) = parse_window("zscore", 20)
        .or_else(|| parse_window("z_score", 20))
        .or_else(|| parse_window("z-score", 20))
        .or_else(|| parse_window("bb_z", 20))
    {
        return Some(format!("__zscore_{n}"));
    }
    if let Some(n) = parse_window("vol_z", 20).or_else(|| parse_window("volz", 20)) {
        return Some(format!("__vol_z_{n}"));
    }
    match_column_name(raw, columns)
}

fn find_percent_after(lower: &str, phrases: &[&str]) -> Option<f64> {
    for p in phrases {
        if let Some(pos) = lower.find(p) {
            let after = &lower[pos + p.len()..];
            let trimmed = after
                .trim_start()
                .trim_start_matches("of")
                .trim_start_matches("by")
                .trim_start_matches("at")
                .trim_start_matches("to")
                .trim_start_matches(':')
                .trim_start();
            if let Some((val, consumed)) = extract_number_at(trimmed) {
                let tail = trimmed[consumed..].trim_start();
                if tail.starts_with('%') || tail.starts_with("pct") || tail.starts_with("percent") {
                    return Some(val.abs());
                }
            }
        }
    }
    None
}

fn find_atr_after(lower: &str, phrases: &[&str]) -> Option<f64> {
    for p in phrases {
        if let Some(pos) = lower.find(p) {
            let after = &lower[pos + p.len()..];
            let trimmed = after
                .trim_start()
                .trim_start_matches("of")
                .trim_start_matches("by")
                .trim_start_matches("at")
                .trim_start();
            if let Some((val, consumed)) = extract_number_at(trimmed) {
                let tail = trimmed[consumed..]
                    .trim_start()
                    .trim_start_matches('x')
                    .trim_start();
                if tail.starts_with("atr") {
                    return Some(val.abs());
                }
            }
        }
    }
    None
}

fn find_percent_before_keyword(lower: &str, keyword: &str) -> Option<f64> {
    let mut start = 0;
    while let Some(rel) = lower[start..].find(keyword) {
        let pos = start + rel;
        let before = lower[..pos].trim_end();
        if let Some(stripped) = before
            .strip_suffix('%')
            .or_else(|| before.strip_suffix("pct"))
            .or_else(|| before.strip_suffix("percent"))
        {
            if let Some(v) = extract_number_before(stripped) {
                return Some(v.abs());
            }
        }
        start = pos + keyword.len();
    }
    None
}

fn find_atr_before_keyword(lower: &str, keyword: &str) -> Option<f64> {
    let mut start = 0;
    while let Some(rel) = lower[start..].find(keyword) {
        let pos = start + rel;
        let before = lower[..pos].trim_end();
        if let Some(stripped) = before.strip_suffix("atr") {
            let stripped = stripped.trim_end().trim_end_matches('x');
            if let Some(v) = extract_number_before(stripped) {
                return Some(v.abs());
            }
        }
        start = pos + keyword.len();
    }
    None
}

fn find_bps(lower: &str, keywords: &[&str]) -> Option<f64> {
    for kw in keywords {
        // "<num> bps <kw>"
        let mut search_from = 0;
        while let Some(rel) = lower[search_from..].find(kw) {
            let pos = search_from + rel;
            let before = lower[..pos].trim_end();
            if let Some(stripped) = before
                .strip_suffix("bps")
                .or_else(|| before.strip_suffix("bp"))
            {
                if let Some(v) = extract_number_before(stripped) {
                    return Some(v);
                }
            }
            // "<kw> <num> bps"
            let after = lower[pos + kw.len()..]
                .trim_start()
                .trim_start_matches("of")
                .trim_start_matches("at")
                .trim_start_matches(':')
                .trim_start();
            if let Some((v, consumed)) = extract_number_at(after) {
                let tail = after[consumed..].trim_start();
                if tail.starts_with("bps") || tail.starts_with("bp") {
                    return Some(v);
                }
            }
            search_from = pos + kw.len();
        }
    }
    None
}

fn parse_take_profit_targets(lower: &str) -> Result<Vec<TakeProfitTarget>> {
    let mut targets = Vec::new();
    let mut idx = 0;
    let bytes = lower.as_bytes();
    while idx < bytes.len() {
        // Look for patterns like "30% at +3%" or "close 30% at 3%" or "scale out 30% at +3%"
        if let Some(rel_at) = lower[idx..].find(" at ") {
            let at_pos = idx + rel_at;
            let before = lower[..at_pos].trim_end();
            let after = lower[at_pos + 4..].trim_start();
            let close_pct = before
                .strip_suffix('%')
                .and_then(extract_number_before)
                .map(f64::abs);
            let profit_pct = extract_number_at(after).and_then(|(v, c)| {
                let tail = after[c..].trim_start();
                if tail.starts_with('%') {
                    Some((v, c + 1))
                } else {
                    None
                }
            });
            // Avoid matching "breakeven at +3%" or "trail at 2%" within the same clause
            let clause_before = before.rsplit(&[',', ';'][..]).next().unwrap_or(before);
            let is_non_tp = clause_before.contains("breakeven")
                || clause_before.contains("break even")
                || clause_before.contains("stop")
                || clause_before.contains("leverage");
            if let (Some(cp), Some((pp, consumed)), false) = (close_pct, profit_pct, is_non_tp) {
                if !(0.01..=100.0).contains(&cp) || pp <= 0. {
                    return Err(DefianceError::InvalidInput(
                        "Invalid take-profit target.".into(),
                    ));
                }
                let clause_window = after[consumed..].split([',', ';']).next().unwrap_or("");
                let move_be = clause_window.contains("breakeven")
                    || clause_window.contains("break even")
                    || clause_window.contains("break-even");
                let act_trail = clause_window.contains("activate trail")
                    || clause_window.contains("enable trail")
                    || clause_window.contains("start trail");
                let mut t = TakeProfitTarget::profit_pct(pp, cp)
                    .of_initial(true)
                    .move_stop_to_breakeven(move_be)
                    .activate_trailing_stop(act_trail)
                    .reason(format!("TP{} hit", targets.len() + 1));
                t.fee_tier = Some(FeeTier::Maker);
                targets.push(t);
                idx = lower.len() - after.len() + consumed;
                continue;
            }
            idx = at_pos + 4;
        } else {
            break;
        }
    }
    Ok(targets)
}

fn parse_condition_fragment(fragment: &str, columns: &[String]) -> Option<PromptCondition> {
    let cleaned = fragment.trim();
    if cleaned.is_empty() {
        return None;
    }
    let lower = cleaned.to_ascii_lowercase();

    // Check explicit comparison operators (longest first)
    let ops: &[(&str, RuleOperator)] = &[
        ("crosses above", RuleOperator::CrossAbove),
        ("cross above", RuleOperator::CrossAbove),
        ("crosses over", RuleOperator::CrossAbove),
        ("crosses below", RuleOperator::CrossBelow),
        ("cross below", RuleOperator::CrossBelow),
        ("crosses under", RuleOperator::CrossBelow),
        (">=", RuleOperator::Gte),
        ("<=", RuleOperator::Lte),
        ("at least", RuleOperator::Gte),
        ("at most", RuleOperator::Lte),
        ("greater than", RuleOperator::Gt),
        ("less than", RuleOperator::Lt),
        ("drops below", RuleOperator::Lt),
        ("falls below", RuleOperator::Lt),
        ("rises above", RuleOperator::Gt),
        ("breaks above", RuleOperator::Gt),
        ("above", RuleOperator::Gt),
        ("below", RuleOperator::Lt),
        ("over", RuleOperator::Gt),
        ("under", RuleOperator::Lt),
        (">", RuleOperator::Gt),
        ("<", RuleOperator::Lt),
    ];

    for (sym, op) in ops {
        if let Some(pos) = lower.find(sym) {
            let lhs_raw = cleaned[..pos].trim();
            let rhs_raw = cleaned[pos + sym.len()..].trim();
            // Pick the last meaningful token/phrase on LHS
            let lhs_tokens: Vec<&str> = lhs_raw.split_whitespace().collect();
            let lhs_obs = (1..=lhs_tokens.len().min(3)).rev().find_map(|k| {
                let slice = lhs_tokens[lhs_tokens.len() - k..].join(" ");
                parse_derived_observable(&slice, columns)
            });
            let Some(obs) = lhs_obs else {
                continue;
            };
            // Parse RHS as either a number or another observable (e.g. "close > sma(20)")
            if let Some((num, _)) = extract_number_at(rhs_raw) {
                return Some(PromptCondition {
                    observable: obs,
                    operator: *op,
                    threshold: Some(num),
                    rhs_observable: None,
                });
            }
            let rhs_tokens: Vec<&str> = rhs_raw.split_whitespace().collect();
            let rhs_obs = (1..=rhs_tokens.len().min(2)).rev().find_map(|k| {
                let slice = rhs_tokens[..k].join(" ");
                parse_derived_observable(&slice, columns)
            });
            if let Some(robs) = rhs_obs {
                return Some(PromptCondition {
                    observable: obs,
                    operator: *op,
                    threshold: None,
                    rhs_observable: Some(robs),
                });
            }
        }
    }

    // Natural-language return move: "5% drop", "drops 5%", "5% dip", "rises 4%", "4% rally"
    let drop_words = ["drop", "dip", "drawdown", "selloff", "pullback", "crash"];
    for w in drop_words {
        if lower.contains(w) {
            if let Some(pct) = find_percent_before_keyword(&lower, w)
                .or_else(|| find_percent_after(&lower, &[w, "drops", "dips", "falls"]))
            {
                return Some(PromptCondition {
                    observable: "__ret_1".to_string(),
                    operator: RuleOperator::Lte,
                    threshold: Some(-pct.abs()),
                    rhs_observable: None,
                });
            }
        }
    }
    let rise_words = ["rally", "spike", "pump", "surge", "gain", "breakout"];
    for w in rise_words {
        if lower.contains(w) {
            if let Some(pct) = find_percent_before_keyword(&lower, w)
                .or_else(|| find_percent_after(&lower, &[w, "rises", "jumps", "surges"]))
            {
                return Some(PromptCondition {
                    observable: "__ret_1".to_string(),
                    operator: RuleOperator::Gte,
                    threshold: Some(pct.abs()),
                    rhs_observable: None,
                });
            }
        }
    }

    None
}

fn split_clauses_on_combinator(text: &str) -> Result<(bool, Vec<String>)> {
    let lower = text.to_ascii_lowercase();
    let is_or = lower.contains(" or ");
    if is_or && (lower.contains(" and ") || lower.contains('&')) {
        return Err(DefianceError::InvalidInput(
            "Use either AND or OR in one rule.".into(),
        ));
    }
    let parts = lower
        .split(if is_or { " or " } else { " and " })
        .flat_map(|part| part.split('&'))
        .map(str::trim)
        .map(str::to_owned)
        .collect();
    Ok((!is_or, parts))
}

fn funding_settings(text: &str) -> Result<(Option<f64>, Option<f64>)> {
    let mut hours = None;
    let mut rate_text = text.to_string();
    if let Some((before, after)) = text.split_once("funding") {
        let prefix = before.trim_end();
        if prefix.ends_with("hourly") {
            hours = Some(1.);
        }
        for suffix in ["hours", "hour", "hrs", "hr", "h"] {
            if let Some(trimmed) = prefix.strip_suffix(suffix) {
                let n = trimmed.trim_end_matches('-').trim_end();
                if let Some(v) = extract_number_before(n) {
                    hours = Some(v);
                    let prev = n.trim_end_matches(|c: char| c.is_ascii_digit() || c == '.');
                    rate_text = format!("{prev}funding{after}");
                    break;
                }
            }
        }
        if let Some((_, cadence)) = after
            .split([',', ';'])
            .next()
            .unwrap_or("")
            .split_once("every ")
        {
            if let Some((n, used)) = extract_number_at(cadence) {
                if cadence[used..].trim_start().starts_with('h') {
                    if hours.is_some_and(|v| v != n) {
                        return Err(DefianceError::InvalidInput(
                            "Conflicting funding intervals.".into(),
                        ));
                    }
                    hours = Some(n);
                }
            }
        }
    }
    Ok((
        find_bps(&rate_text, &["hourly funding", "funding rate", "funding"]),
        hours,
    ))
}

fn infer_side(text: &str) -> TradeSide {
    let lower = text.to_ascii_lowercase();
    let short_pos = ["short", "sell", "fade"]
        .into_iter()
        .filter_map(|w| lower.find(w))
        .min();
    let long_pos = ["long", "buy"]
        .into_iter()
        .filter_map(|w| lower.find(w))
        .min();
    match (long_pos, short_pos) {
        (Some(l), Some(s)) => {
            if s < l {
                TradeSide::Short
            } else {
                TradeSide::Long
            }
        }
        (None, Some(_)) => TradeSide::Short,
        _ => TradeSide::Long,
    }
}

/// Compile a natural-language trading prompt against a dataframe's actual schema and bar interval.
pub fn compile_prompt(bars: &[DataframeBar], prompt: &str) -> Result<CompiledPromptPlan> {
    let normalized = prompt
        .trim()
        .replace('×', "x")
        .replace('≥', ">=")
        .replace('≤', "<=");
    let trimmed = normalized.as_str();
    if trimmed.is_empty() {
        return Err(DefianceError::InvalidInput(
            "prompt must not be empty.".to_string(),
        ));
    }
    let columns = available_columns(bars);
    let lower = trimmed.to_ascii_lowercase();
    let bar_ms = median_bar_ms(bars);

    // Extract leverage ("10x", "at 5x", "leverage 10", or "leverage from lev")
    let mut leverage = None;
    let mut leverage_column = None;
    if let Some(pos) = lower.find("leverage from ") {
        let tok = trimmed[pos + 14..].split_whitespace().next().unwrap_or("");
        leverage_column = Some(match_column_name(tok, &columns).ok_or_else(|| {
            DefianceError::InvalidInput(format!("Unknown leverage column {tok}"))
        })?);
    }
    if leverage_column.is_none() {
        // Look for `<num>x` not followed by `atr`
        let bytes = lower.as_bytes();
        for i in 0..bytes.len() {
            if bytes[i] == b'x' {
                let next_ok = i + 1 >= bytes.len() || !bytes[i + 1].is_ascii_alphanumeric();
                let tail = lower[i + 1..].trim_start();
                if next_ok && !tail.starts_with("atr") {
                    if let Some(v) = extract_number_before(&lower[..i]) {
                        leverage = Some(v);
                        break;
                    }
                }
            }
        }
        if leverage.is_none() {
            if let Some(pos) = lower.find("leverage") {
                let after = lower[pos + 8..]
                    .trim_start()
                    .trim_start_matches("of")
                    .trim_start_matches("at")
                    .trim_start_matches(':')
                    .trim_start();
                if let Some((v, _)) = extract_number_at(after) {
                    leverage = Some(v);
                }
            }
        }
    }

    if leverage.is_some_and(|v| !(0.1..=200.0).contains(&v)) {
        return Err(DefianceError::InvalidInput(
            "Leverage must be between 0.1 and 200.".into(),
        ));
    }
    // Extract sizing
    let size_pct = find_percent_after(&lower, &["size ", "margin ", "position size "])
        .or_else(|| find_percent_before_keyword(&lower, "size"))
        .or_else(|| find_percent_before_keyword(&lower, "margin"));
    if size_pct.is_some_and(|v| !(0.01..=100.).contains(&v)) {
        return Err(DefianceError::InvalidInput(
            "Invalid margin percentage.".into(),
        ));
    }
    let mut size_usd = None;
    if let Some(pos) = lower.find('$') {
        if let Some((v, _)) = extract_number_at(&lower[pos + 1..]) {
            if v <= 0. {
                return Err(DefianceError::InvalidInput("Invalid margin amount.".into()));
            }
            size_usd = Some(v);
        }
    }

    // Fees & slippage
    let maker_fee_bps = find_bps(&lower, &["maker fee", "maker"]);
    let taker_fee_bps = find_bps(&lower, &["taker fee", "taker"]);
    let fee_bps = if maker_fee_bps.is_none() && taker_fee_bps.is_none() {
        find_bps(&lower, &["fees", "fee", "cost"])
    } else {
        None
    };
    let slippage_bps = find_bps(&lower, &["slippage", "slip"]);

    // Funding
    let (funding_rate_bps, funding_interval_hours) = funding_settings(&lower)?;
    let mut funding_rate_column = None;
    if let Some((pos, kw)) = ["funding from ", "funding rate from "]
        .into_iter()
        .find_map(|kw| lower.find(kw).map(|pos| (pos, kw)))
    {
        let tok = trimmed[pos + kw.len()..]
            .split_whitespace()
            .next()
            .unwrap_or("");
        funding_rate_column =
            Some(match_column_name(tok, &columns).ok_or_else(|| {
                DefianceError::InvalidInput(format!("Unknown funding column {tok}"))
            })?);
    } else if funding_rate_bps.is_none()
        && (lower.contains("with funding")
            || lower.contains("include funding")
            || funding_interval_hours.is_some())
    {
        funding_rate_column = Some(
            match_column_name("funding_rate", &columns)
                .or_else(|| match_column_name("funding", &columns))
                .ok_or_else(|| {
                    DefianceError::InvalidInput(
                        "Specify a funding rate in bps or an available funding column.".into(),
                    )
                })?,
        );
    }

    // Stops & targets
    let trailing_stop_pct = find_percent_after(
        &lower,
        &[
            "trailing stop",
            "trail remaining",
            "trail runner",
            "trail by",
            "trail",
        ],
    )
    .or_else(|| find_percent_before_keyword(&lower, "trailing stop"))
    .or_else(|| find_percent_before_keyword(&lower, "trailing"));
    let trailing_stop_atr = find_atr_after(&lower, &["trailing stop", "trail by", "trail"])
        .or_else(|| find_atr_before_keyword(&lower, "trailing stop"))
        .or_else(|| find_atr_before_keyword(&lower, "trailing"));
    let breakeven_trigger_pct = find_percent_after(
        &lower,
        &["breakeven at", "break even at", "move stop to breakeven at"],
    );
    let stop_loss_pct = find_percent_after(&lower, &["stop loss", "stop-loss", "sl"])
        .or_else(|| find_percent_before_keyword(&lower, "stop loss"))
        .or_else(|| find_percent_before_keyword(&lower, "sl"));
    let stop_loss_atr = find_atr_after(&lower, &["stop loss", "stop-loss", "sl", "stop"])
        .or_else(|| find_atr_before_keyword(&lower, "stop loss"))
        .or_else(|| find_atr_before_keyword(&lower, "stop"));
    let take_profit_pct = find_percent_after(&lower, &["take profit", "take-profit", "tp "])
        .or_else(|| find_percent_before_keyword(&lower, "take profit"))
        .or_else(|| find_percent_before_keyword(&lower, "tp"));
    let take_profit_atr = find_atr_after(&lower, &["take profit", "take-profit", "tp"])
        .or_else(|| find_atr_before_keyword(&lower, "take profit"));
    let take_profit_targets = parse_take_profit_targets(&lower)?;

    // Hold duration ("hold 5 bars", "hold for 3 days", "hold 24 hours")
    let mut hold_bars = None;
    for kw in ["hold for ", "hold ", "holding for ", "holding "] {
        if let Some(pos) = lower.find(kw) {
            let after = &lower[pos + kw.len()..];
            if let Some((num, consumed)) = extract_number_at(after) {
                let unit = after[consumed..].trim_start();
                if num <= 0.0 {
                    return Err(DefianceError::InvalidInput(
                        "Hold duration must be positive.".into(),
                    ));
                }
                let bars_count = if unit.starts_with("day") || unit.starts_with('d') {
                    ((num * 86_400_000.0) / bar_ms as f64).round().max(1.0) as usize
                } else if unit.starts_with("hour")
                    || unit.starts_with("hr")
                    || unit.starts_with('h')
                {
                    ((num * 3_600_000.0) / bar_ms as f64).round().max(1.0) as usize
                } else if unit.starts_with("week") || unit.starts_with('w') {
                    ((num * 7.0 * 86_400_000.0) / bar_ms as f64)
                        .round()
                        .max(1.0) as usize
                } else if unit.starts_with('m') || unit.starts_with('s') {
                    let millis = if unit.starts_with('m') {
                        60_000.0
                    } else {
                        1000.0
                    };
                    (num * millis / bar_ms as f64).round().max(1.) as usize
                } else {
                    num.round().max(1.0) as usize
                };
                hold_bars = Some(bars_count);
                break;
            }
        }
    }

    let entry_order_type = if lower.contains("limit order")
        || lower.contains("limit entry")
        || lower.contains("maker entry")
    {
        Some(OrderType::Limit)
    } else {
        None
    };

    // Split exit clauses ("close when ...", "exit when ...") from entry portion
    let mut entry_segment = trimmed.to_string();
    let mut exit_conditions = Vec::new();
    let mut exit_match_all = true;
    for exit_kw in [
        "close when ",
        "exit when ",
        "flatten when ",
        "close if ",
        "exit if ",
        "stop if ",
        "stop when ",
    ] {
        if let Some(pos) = entry_segment.to_ascii_lowercase().find(exit_kw) {
            let after = entry_segment[pos + exit_kw.len()..].to_string();
            let exit_clause = after.split([',', ';']).next().unwrap_or(&after);
            let (all, parts) = split_clauses_on_combinator(exit_clause)?;
            exit_match_all = all;
            for part in parts {
                let cond = parse_condition_fragment(&part, &columns).ok_or_else(|| {
                    DefianceError::InvalidInput(format!("Unsupported exit condition {part}"))
                })?;
                exit_conditions.push(cond);
            }
            entry_segment = format!(
                "{} {}",
                entry_segment[..pos].trim(),
                after
                    .split_once([',', ';'])
                    .map(|(_, rest)| rest)
                    .unwrap_or("")
            );
        }
    }

    // Parse entry rules (supports dual-side prompts like "long when X > 1, short when X < -1")
    let mut entry_rules: Vec<PromptEntryRule> = Vec::new();
    let mut signal_column = None;

    for seg in entry_segment.split(&[',', ';'][..]) {
        let s = seg.trim();
        if s.is_empty() {
            continue;
        }
        let s_low = s.to_ascii_lowercase();
        if s_low.contains("scale out")
            || s_low.contains("trail")
            || s_low.contains("stop loss")
            || s_low.contains("take profit")
            || s_low.contains("funding")
            || s_low.contains("fee")
            || s_low.contains("breakeven")
            || s_low.starts_with("hold")
        {
            // Skip pure risk/exit clause unless it has an explicit "when" / "if" entry trigger
            if !s_low.contains(" when ") && !s_low.contains(" if ") && !s_low.contains(" after ") {
                continue;
            }
        }
        let side = infer_side(s);
        let cond_body = if let Some(p) = s_low.find(" when ") {
            &s[p + 6..]
        } else if let Some(p) = s_low.find(" if ") {
            &s[p + 4..]
        } else if let Some(p) = s_low.find(" after ") {
            &s[p + 7..]
        } else {
            s
        };
        let (match_all, parts) = split_clauses_on_combinator(cond_body)?;
        let mut conds = Vec::new();
        for part in parts {
            if let Some(c) = parse_condition_fragment(&part, &columns) {
                conds.push(c);
            } else if part.contains(['>', '<', '='])
                || part.split_whitespace().any(|w| {
                    matches!(
                        w,
                        "above"
                            | "below"
                            | "cross"
                            | "crosses"
                            | "greater"
                            | "less"
                            | "over"
                            | "under"
                    )
                })
                || (cond_body != s
                    && ![
                        "hold",
                        "trail",
                        "size",
                        "scale out",
                        "stop loss",
                        "take profit",
                        "move stop",
                    ]
                    .iter()
                    .any(|k| part.starts_with(k)))
            {
                return Err(DefianceError::InvalidInput(format!(
                    "Unsupported entry condition {part}"
                )));
            }
        }
        if !conds.is_empty() {
            entry_rules.push(PromptEntryRule {
                side,
                match_all,
                conditions: conds,
            });
        }
    }

    // Fallback: check if prompt references an explicit signal column ("trade signal column", "follow sig")
    if entry_rules.is_empty() {
        for cand in ["signal", "sig", "side", "direction", "action"] {
            if let Some(col) = match_column_name(cand, &columns) {
                if lower.contains(&col.to_ascii_lowercase()) || lower.contains("signal") {
                    signal_column = Some(col);
                    break;
                }
            }
        }
    }

    if signal_column.is_some() && !exit_conditions.is_empty() {
        return Err(DefianceError::InvalidInput(
            "Use an entry rule with explicit exit conditions.".into(),
        ));
    }
    if entry_rules.is_empty() && signal_column.is_none() {
        let feat_list = columns[5..].join(", ");
        return Err(DefianceError::InvalidInput(format!(
            "Could not compile an entry rule from prompt. Available dataframe columns: [close, open, high, low, volume{extra}]. Example: \"Long 5x when score > 1.0, close when score < 0\" or \"Buy after a 5% drop and hold 3 days\".",
            extra = if feat_list.is_empty() { String::new() } else { format!(", {feat_list}") }
        )));
    }

    // Collect derived series needed
    let mut derived = Vec::new();
    for obs in entry_rules
        .iter()
        .flat_map(|r| r.conditions.iter())
        .chain(exit_conditions.iter())
        .flat_map(|c| std::iter::once(c.observable.as_str()).chain(c.rhs_observable.as_deref()))
    {
        if obs.starts_with("__") && !derived.iter().any(|d| d == obs) {
            derived.push(obs.to_string());
        }
    }

    // Build clean human summary (zero colons, middots, em-dashes)
    let mut summary_parts = Vec::new();
    if let Some(ref sc) = signal_column {
        summary_parts.push(format!("Trades {sc} signals"));
    } else {
        for r in &entry_rules {
            let side_w = if r.side == TradeSide::Long {
                "Long"
            } else {
                "Short"
            };
            let joiner = if r.match_all { " and " } else { " or " };
            let expr = r
                .conditions
                .iter()
                .map(format_condition)
                .collect::<Vec<_>>()
                .join(joiner);
            summary_parts.push(format!("{side_w} when {expr}"));
        }
    }
    if let Some(lev) = leverage {
        summary_parts.push(format!("at {lev:.1}x leverage"));
    }
    if !take_profit_targets.is_empty() {
        summary_parts.push(format!(
            "with {} partial TP targets",
            take_profit_targets.len()
        ));
    }
    if let Some(ts) = trailing_stop_pct {
        summary_parts.push(format!("and {ts:.1}% trailing stop"));
    } else if let Some(hb) = hold_bars {
        summary_parts.push(format!("holding {hb} bars"));
    }
    let summary = summary_parts.join(", ");

    Ok(CompiledPromptPlan {
        prompt: prompt.trim().to_string(),
        summary,
        entry_rules,
        exit_conditions,
        exit_match_all,
        signal_column,
        leverage,
        leverage_column,
        size_pct,
        size_usd,
        fee_bps,
        maker_fee_bps,
        taker_fee_bps,
        slippage_bps,
        funding_rate_bps,
        funding_rate_column,
        funding_interval_hours,
        stop_loss_pct,
        stop_loss_atr,
        take_profit_pct,
        take_profit_atr,
        trailing_stop_pct,
        trailing_stop_atr,
        breakeven_trigger_pct,
        take_profit_targets,
        hold_bars,
        entry_order_type,
        derived_columns: derived,
    })
}

fn format_observable(obs: &str) -> String {
    if let Some(n) = obs.strip_prefix("__rsi_") {
        return format!("RSI({n})");
    }
    if let Some(n) = obs.strip_prefix("__sma_") {
        return format!("SMA({n})");
    }
    if let Some(n) = obs.strip_prefix("__ema_") {
        return format!("EMA({n})");
    }
    if let Some(n) = obs.strip_prefix("__ret_") {
        return format!("Return({n})%");
    }
    if let Some(n) = obs.strip_prefix("__zscore_") {
        return format!("Z-Score({n})");
    }
    if let Some(n) = obs.strip_prefix("__vol_z_") {
        return format!("Vol Z({n})");
    }
    obs.to_string()
}

fn format_condition(c: &PromptCondition) -> String {
    let op = match c.operator {
        RuleOperator::Gt => ">",
        RuleOperator::Gte => ">=",
        RuleOperator::Lt => "<",
        RuleOperator::Lte => "<=",
        RuleOperator::CrossAbove => "crosses above",
        RuleOperator::CrossBelow => "crosses below",
    };
    let lhs = format_observable(&c.observable);
    if let Some(ref rhs) = c.rhs_observable {
        format!("{lhs} {op} {}", format_observable(rhs))
    } else if let Some(thr) = c.threshold {
        format!("{lhs} {op} {thr}")
    } else {
        lhs
    }
}

/// Precompute strictly causal derived indicator series referenced by a `CompiledPromptPlan`.
pub(crate) fn compute_derived_series(
    bars: &[DataframeBar],
    derived_names: &[String],
) -> HashMap<String, Vec<Option<f64>>> {
    let n = bars.len();
    let mut map = HashMap::new();
    for name in derived_names {
        if let Some(w_str) = name.strip_prefix("__ret_") {
            let w = w_str.parse::<usize>().unwrap_or(1).max(1);
            let mut series = vec![None; n];
            for i in w..n {
                let prev = bars[i - w].close;
                if prev > 0.0 {
                    series[i] = Some(((bars[i].close - prev) / prev) * 100.0);
                }
            }
            map.insert(name.clone(), series);
        } else if let Some(w_str) = name.strip_prefix("__sma_") {
            let w = w_str.parse::<usize>().unwrap_or(20).max(1);
            let mut series = vec![None; n];
            let mut sum = 0.0;
            for i in 0..n {
                sum += bars[i].close;
                if i >= w {
                    sum -= bars[i - w].close;
                }
                if i + 1 >= w {
                    series[i] = Some(sum / w as f64);
                }
            }
            map.insert(name.clone(), series);
        } else if let Some(w_str) = name.strip_prefix("__ema_") {
            let w = w_str.parse::<usize>().unwrap_or(20).max(1);
            let mut series = vec![None; n];
            let k = 2.0 / (w as f64 + 1.0);
            let mut ema = bars[0].close;
            for i in 0..n {
                ema = if i == 0 {
                    bars[i].close
                } else {
                    bars[i].close * k + ema * (1.0 - k)
                };
                if i + 1 >= w {
                    series[i] = Some(ema);
                }
            }
            map.insert(name.clone(), series);
        } else if let Some(w_str) = name.strip_prefix("__rsi_") {
            let w = w_str.parse::<usize>().unwrap_or(14).max(1);
            let mut series = vec![None; n];
            if n > w {
                let mut gain = 0.0;
                let mut loss = 0.0;
                for i in 1..=w {
                    let d = bars[i].close - bars[i - 1].close;
                    if d >= 0.0 {
                        gain += d;
                    } else {
                        loss += -d;
                    }
                }
                let mut avg_g = gain / w as f64;
                let mut avg_l = loss / w as f64;
                series[w] = Some(if avg_l <= 1e-12 {
                    100.0
                } else {
                    100.0 - 100.0 / (1.0 + avg_g / avg_l)
                });
                for i in (w + 1)..n {
                    let d = bars[i].close - bars[i - 1].close;
                    let g = d.max(0.0);
                    let l = (-d).max(0.0);
                    avg_g = (avg_g * (w as f64 - 1.0) + g) / w as f64;
                    avg_l = (avg_l * (w as f64 - 1.0) + l) / w as f64;
                    series[i] = Some(if avg_l <= 1e-12 {
                        100.0
                    } else {
                        100.0 - 100.0 / (1.0 + avg_g / avg_l)
                    });
                }
            }
            map.insert(name.clone(), series);
        } else if let Some(w_str) = name.strip_prefix("__zscore_") {
            let w = w_str.parse::<usize>().unwrap_or(20).max(2);
            let mut series = vec![None; n];
            for i in (w - 1)..n {
                let slice = &bars[i + 1 - w..=i];
                let mean = slice.iter().map(|b| b.close).sum::<f64>() / w as f64;
                let var = slice.iter().map(|b| (b.close - mean).powi(2)).sum::<f64>() / w as f64;
                let sd = var.sqrt();
                if sd > 1e-12 {
                    series[i] = Some((bars[i].close - mean) / sd);
                }
            }
            map.insert(name.clone(), series);
        } else if let Some(w_str) = name.strip_prefix("__vol_z_") {
            let w = w_str.parse::<usize>().unwrap_or(20).max(2);
            let mut series = vec![None; n];
            for i in (w - 1)..n {
                let slice = &bars[i + 1 - w..=i];
                let mean = slice.iter().map(|b| b.volume).sum::<f64>() / w as f64;
                let var = slice.iter().map(|b| (b.volume - mean).powi(2)).sum::<f64>() / w as f64;
                let sd = var.sqrt();
                if sd > 1e-12 {
                    series[i] = Some((bars[i].volume - mean) / sd);
                }
            }
            map.insert(name.clone(), series);
        }
    }
    map
}

fn eval_observable(
    bar: &DataframeBar,
    idx: usize,
    obs: &str,
    derived: &HashMap<String, Vec<Option<f64>>>,
) -> Option<f64> {
    if let Some(series) = derived.get(obs) {
        return series.get(idx).copied().flatten();
    }
    bar.feature_f64(obs).or(match obs {
        "open" => Some(bar.open),
        "high" => Some(bar.high),
        "low" => Some(bar.low),
        "close" => Some(bar.close),
        "volume" => Some(bar.volume),
        _ => None,
    })
}

fn eval_prompt_condition(
    c: &PromptCondition,
    bar: &DataframeBar,
    ctx: &StrategyContext<'_>,
    derived: &HashMap<String, Vec<Option<f64>>>,
) -> bool {
    let Some(cur) = eval_observable(bar, ctx.index, &c.observable, derived) else {
        return false;
    };
    let prev = ctx
        .prev_bar
        .and_then(|pb| eval_observable(pb, ctx.index - 1, &c.observable, derived));
    let Some(rhs_cur) = (if let Some(ref ro) = c.rhs_observable {
        eval_observable(bar, ctx.index, ro, derived)
    } else {
        c.threshold
    }) else {
        return false;
    };
    let rhs_prev = if let Some(ref ro) = c.rhs_observable {
        ctx.prev_bar
            .and_then(|pb| eval_observable(pb, ctx.index - 1, ro, derived))
    } else {
        c.threshold
    };
    match c.operator {
        RuleOperator::Gt => cur > rhs_cur,
        RuleOperator::Gte => cur >= rhs_cur,
        RuleOperator::Lt => cur < rhs_cur,
        RuleOperator::Lte => cur <= rhs_cur,
        RuleOperator::CrossAbove => match (prev, rhs_prev) {
            (Some(p), Some(rp)) => p <= rp && cur > rhs_cur,
            _ => false,
        },
        RuleOperator::CrossBelow => match (prev, rhs_prev) {
            (Some(p), Some(rp)) => p >= rp && cur < rhs_cur,
            _ => false,
        },
    }
}

/// Apply a compiled prompt plan onto `BacktestOptions` (preserving any explicit option overrides).
pub(crate) fn apply_compiled_prompt(
    options: &mut BacktestOptions,
    bars: &[DataframeBar],
    plan: &CompiledPromptPlan,
) {
    if !options.explicit.leverage && options.leverage == 1.0 {
        if let Some(lev) = plan.leverage {
            options.leverage = lev;
        }
    }
    if !options.explicit.leverage && options.leverage_column.is_none() {
        options.leverage_column = plan.leverage_column.clone();
    }
    if !options.explicit.size_pct && options.size_pct == 100.0 {
        if let Some(sp) = plan.size_pct {
            options.size_pct = sp;
        }
    }
    if !options.explicit.size_pct && options.size_usd.is_none() {
        options.size_usd = plan.size_usd;
    }
    if options.maker_fee_bps.is_none() {
        options.maker_fee_bps = plan.maker_fee_bps;
    }
    if options.taker_fee_bps.is_none() {
        options.taker_fee_bps = plan.taker_fee_bps;
    }
    if !options.explicit.fee_bps && options.fee_bps == 5.0 {
        if let Some(fb) = plan.fee_bps {
            options.fee_bps = fb;
        }
    }
    if !options.explicit.slippage_bps && options.slippage_bps == 0.0 {
        if let Some(sb) = plan.slippage_bps {
            options.slippage_bps = sb;
        }
    }
    if !options.explicit.funding_rate_bps && options.funding_rate_bps == 0.0 {
        if let Some(fr) = plan.funding_rate_bps {
            options.funding_rate_bps = fr;
        }
    }
    if !options.explicit.funding_rate_bps && options.funding_rate_column.is_none() {
        options.funding_rate_column = plan.funding_rate_column.clone();
    }
    if !options.explicit.funding_interval_hours && options.funding_interval_hours == 8.0 {
        if let Some(h) = plan.funding_interval_hours {
            options.funding_interval_hours = h;
        }
    }
    if options.stop_loss_pct.is_none() {
        options.stop_loss_pct = plan.stop_loss_pct;
    }
    if options.stop_loss_atr.is_none() {
        options.stop_loss_atr = plan.stop_loss_atr;
    }
    if options.take_profit_pct.is_none() {
        options.take_profit_pct = plan.take_profit_pct;
    }
    if options.take_profit_atr.is_none() {
        options.take_profit_atr = plan.take_profit_atr;
    }
    if options.trailing_stop_pct.is_none() {
        options.trailing_stop_pct = plan.trailing_stop_pct;
    }
    if options.trailing_stop_atr.is_none() {
        options.trailing_stop_atr = plan.trailing_stop_atr;
    }
    if options.breakeven_trigger_pct.is_none() {
        options.breakeven_trigger_pct = plan.breakeven_trigger_pct;
    }
    if options.take_profit_targets.is_none() && !plan.take_profit_targets.is_empty() {
        options.take_profit_targets = Some(plan.take_profit_targets.clone());
    }
    if options.hold_bars.is_none() {
        options.hold_bars = plan.hold_bars;
    }
    if options.signal_column.is_none() && plan.entry_rules.is_empty() {
        options.signal_column = plan.signal_column.clone();
        if plan.entry_order_type == Some(OrderType::Limit) && !options.explicit.entry_fee_tier {
            options.entry_fee_tier = FeeTier::Maker;
        }
    }

    if options.strategy.is_none() && !plan.entry_rules.is_empty() {
        let derived = compute_derived_series(bars, &plan.derived_columns);
        let rules = plan.entry_rules.clone();
        let exits = plan.exit_conditions.clone();
        let exit_match_all = plan.exit_match_all;
        let entry_order_type = plan.entry_order_type;
        let summary = plan.summary.clone();
        options.strategy = Some(Box::new(move |bar, ctx| {
            if ctx.position.is_some() && !exits.is_empty() {
                let hit = |c: &PromptCondition| eval_prompt_condition(c, bar, ctx, &derived);
                if if exit_match_all {
                    exits.iter().all(hit)
                } else {
                    exits.iter().any(hit)
                } {
                    return Some(SignalOrder::close().reason("Prompt exit condition"));
                }
            }
            for rule in &rules {
                let matched = if rule.match_all {
                    rule.conditions
                        .iter()
                        .all(|c| eval_prompt_condition(c, bar, ctx, &derived))
                } else {
                    rule.conditions
                        .iter()
                        .any(|c| eval_prompt_condition(c, bar, ctx, &derived))
                };
                if matched {
                    let act = if rule.side == TradeSide::Long {
                        SignalAction::Long
                    } else {
                        SignalAction::Short
                    };
                    let mut order = SignalOrder::new(act).reason(summary.clone());
                    if let Some(ot) = entry_order_type {
                        order.order_type = Some(ot);
                    }
                    return Some(order);
                }
            }
            None
        }));
    }
}
