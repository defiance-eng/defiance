use crate::dataframe::DataframeBacktestResult;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BacktestCardFormat {
    Landscape16x9,
    Portrait4x5,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BacktestCardTheme {
    Dark,
    Paper,
}

#[derive(Debug, Clone, Copy)]
pub struct BacktestCardOptions {
    pub format: BacktestCardFormat,
    pub theme: BacktestCardTheme,
}

impl Default for BacktestCardOptions {
    fn default() -> Self {
        Self {
            format: BacktestCardFormat::Landscape16x9,
            theme: BacktestCardTheme::Dark,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct BacktestHtmlOptions {
    pub theme: BacktestCardTheme,
}

impl Default for BacktestHtmlOptions {
    fn default() -> Self {
        Self {
            theme: BacktestCardTheme::Dark,
        }
    }
}

fn escape_xml(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn clip(s: &str, max_chars: usize) -> String {
    let chars: Vec<char> = s.chars().collect();
    if chars.len() <= max_chars {
        s.to_string()
    } else {
        let mut out: String = chars
            .into_iter()
            .take(max_chars.saturating_sub(1))
            .collect();
        out.push('…');
        out
    }
}

fn fmt_signed_pct(v: f64) -> String {
    let clean = if v.abs() < 0.005 { 0.0 } else { v };
    if clean >= 0.0 {
        format!("+{clean:.2}%")
    } else {
        format!("{clean:.2}%")
    }
}

fn fmt_usd(v: f64) -> String {
    let abs = v.abs().round() as i64;
    let digits = abs.to_string();
    let mut grouped = String::new();
    for (idx, ch) in digits.chars().rev().enumerate() {
        if idx > 0 && idx % 3 == 0 {
            grouped.push(',');
        }
        grouped.push(ch);
    }
    let formatted: String = grouped.chars().rev().collect();
    if v < 0.0 {
        format!("-${formatted}")
    } else {
        format!("${formatted}")
    }
}

fn price(v: f64) -> String {
    if v < 0.0001 {
        v.to_string()
    } else if v < 0.01 {
        format!("{v:.8}")
    } else {
        format!("{v:.4}")
    }
}

fn short_date(iso: &str) -> String {
    iso.get(..10).unwrap_or(iso).to_string()
}

/// Render a Defiance Quiet Ledger Strategy-first SVG share card (`16:9` or `4:5`, `Dark` or `Paper`).
pub fn render_backtest_card_svg(
    res: &DataframeBacktestResult,
    options: BacktestCardOptions,
) -> String {
    let (w, h) = match options.format {
        BacktestCardFormat::Landscape16x9 => (1200.0_f64, 675.0_f64),
        BacktestCardFormat::Portrait4x5 => (720.0_f64, 900.0_f64),
    };
    let (bg, surface, border, fg, muted, teal, red) = match options.theme {
        BacktestCardTheme::Dark => (
            "#0b0c0d", "#121416", "#23272b", "#f3f4f6", "#8c959f", "#2dd4bf", "#f87171",
        ),
        BacktestCardTheme::Paper => (
            "#f6f5f0", "#ffffff", "#dedbd2", "#141414", "#666259", "#0f766e", "#dc2626",
        ),
    };
    let ret_color = if res.stats.return_pct >= 0.0 {
        teal
    } else {
        red
    };
    let ret_str = fmt_signed_pct(res.stats.return_pct);
    let bh_str = fmt_signed_pct(res.stats.buy_hold_pct);
    let wr_str = res
        .stats
        .win_rate
        .map(|w| format!("{:.0}%", w.round()))
        .unwrap_or_else(|| "—".to_string());
    let exec_str = if (res.maker_fee_bps - res.taker_fee_bps).abs() > 1e-6 {
        format!(
            "{}/{} bps {}",
            res.maker_fee_bps, res.taker_fee_bps, res.venue
        )
    } else {
        format!("{} bps {}", res.taker_fee_bps, res.venue)
    };

    let (chart_x, chart_y, chart_w, chart_h) = match options.format {
        BacktestCardFormat::Landscape16x9 => (610.0, 210.0, 530.0, 320.0),
        BacktestCardFormat::Portrait4x5 => (48.0, 420.0, 624.0, 310.0),
    };

    let eq_vals: Vec<f64> = res.equity_curve.iter().map(|(_, v)| *v).collect();
    let bh_vals: Vec<f64> = res.benchmark_curve.iter().map(|(_, v)| *v).collect();
    let init = res.stats.initial_cash;
    let mut min_r = 0.0_f64;
    let mut max_r = 0.0_f64;
    for v in eq_vals.iter().chain(bh_vals.iter()) {
        let r = ((*v - init) / init) * 100.0;
        min_r = min_r.min(r);
        max_r = max_r.max(r);
    }
    let span = (max_r - min_r).max(1.0);
    let pad = span * 0.1;
    let lo = min_r - pad;
    let hi = max_r + pad;

    let build_path = |vals: &[f64]| -> String {
        if vals.is_empty() {
            return String::new();
        }
        let denom = (vals.len().saturating_sub(1)).max(1) as f64;
        let mut d = String::new();
        for (idx, v) in vals.iter().enumerate() {
            let r = ((*v - init) / init) * 100.0;
            let x = chart_x + (idx as f64 / denom) * chart_w;
            let y = chart_y + chart_h - ((r - lo) / (hi - lo)) * chart_h;
            if idx == 0 {
                d.push_str(&format!("M{x:.1},{y:.1}"));
            } else {
                d.push_str(&format!(" L{x:.1},{y:.1}"));
            }
        }
        d
    };

    let eq_path = build_path(&eq_vals);
    let bh_path = build_path(&bh_vals);
    let area_path = if !eq_path.is_empty() {
        format!(
            "{eq_path} L{:.1},{:.1} L{:.1},{:.1} Z",
            chart_x + chart_w,
            chart_y + chart_h,
            chart_x,
            chart_y + chart_h
        )
    } else {
        String::new()
    };

    let flow_svg = match options.format {
        BacktestCardFormat::Landscape16x9 => format!(
            r##"<rect x="48" y="210" width="520" height="320" rx="14" fill="{surface}" stroke="{border}" stroke-width="1"/>
  <rect x="72" y="304" width="144" height="118" rx="10" fill="{bg}" stroke="{border}" stroke-width="1"/>
  <text x="86" y="328" fill="{teal}" font-size="12" font-family="ui-sans-serif, system-ui">Data</text>
  <text x="86" y="362" fill="{fg}" font-size="16" font-weight="600" font-family="ui-sans-serif, system-ui">{dt}</text>
  <text x="86" y="386" fill="{muted}" font-size="12" font-family="ui-sans-serif, system-ui">{ds}</text>
  <line x1="216" y1="363" x2="236" y2="363" stroke="{teal}" stroke-width="1.5"/>
  <rect x="236" y="304" width="144" height="118" rx="10" fill="{bg}" stroke="{border}" stroke-width="1"/>
  <text x="250" y="328" fill="#a78bfa" font-size="12" font-family="ui-sans-serif, system-ui">Strategy</text>
  <text x="250" y="362" fill="{fg}" font-size="15" font-weight="600" font-family="ui-sans-serif, system-ui">{st}</text>
  <text x="250" y="386" fill="{muted}" font-size="12" font-family="ui-sans-serif, system-ui">{ss}</text>
  <line x1="380" y1="363" x2="400" y2="363" stroke="#a78bfa" stroke-width="1.5"/>
  <rect x="400" y="304" width="144" height="118" rx="10" fill="{bg}" stroke="{border}" stroke-width="1"/>
  <text x="414" y="328" fill="{muted}" font-size="12" font-family="ui-sans-serif, system-ui">Order</text>
  <text x="414" y="362" fill="{fg}" font-size="15" font-weight="600" font-family="ui-sans-serif, system-ui">{ot}</text>
  <text x="414" y="386" fill="{muted}" font-size="12" font-family="ui-sans-serif, system-ui">{os}</text>"##,
            dt = escape_xml(&clip(&res.flow_summary.data_title, 15)),
            ds = escape_xml(&clip(&res.flow_summary.data_subtitle, 19)),
            st = escape_xml(&clip(&res.flow_summary.strategy_title, 16)),
            ss = escape_xml(&clip(&res.flow_summary.strategy_subtitle, 19)),
            ot = escape_xml(&clip(&res.flow_summary.order_title, 16)),
            os = escape_xml(&clip(&res.flow_summary.order_subtitle, 19)),
        ),
        BacktestCardFormat::Portrait4x5 => format!(
            r##"<rect x="48" y="210" width="624" height="176" rx="14" fill="{surface}" stroke="{border}" stroke-width="1"/>
  <rect x="68" y="236" width="182" height="122" rx="10" fill="{bg}" stroke="{border}" stroke-width="1"/>
  <text x="82" y="262" fill="{teal}" font-size="12" font-family="ui-sans-serif, system-ui">Data</text>
  <text x="82" y="296" fill="{fg}" font-size="16" font-weight="600" font-family="ui-sans-serif, system-ui">{dt}</text>
  <text x="82" y="320" fill="{muted}" font-size="12" font-family="ui-sans-serif, system-ui">{ds}</text>
  <rect x="269" y="236" width="182" height="122" rx="10" fill="{bg}" stroke="{border}" stroke-width="1"/>
  <text x="283" y="262" fill="#a78bfa" font-size="12" font-family="ui-sans-serif, system-ui">Strategy</text>
  <text x="283" y="296" fill="{fg}" font-size="15" font-weight="600" font-family="ui-sans-serif, system-ui">{st}</text>
  <text x="283" y="320" fill="{muted}" font-size="12" font-family="ui-sans-serif, system-ui">{ss}</text>
  <rect x="470" y="236" width="182" height="122" rx="10" fill="{bg}" stroke="{border}" stroke-width="1"/>
  <text x="484" y="262" fill="{muted}" font-size="12" font-family="ui-sans-serif, system-ui">Order</text>
  <text x="484" y="296" fill="{fg}" font-size="15" font-weight="600" font-family="ui-sans-serif, system-ui">{ot}</text>
  <text x="484" y="320" fill="{muted}" font-size="12" font-family="ui-sans-serif, system-ui">{os}</text>"##,
            dt = escape_xml(&clip(&res.flow_summary.data_title, 17)),
            ds = escape_xml(&clip(&res.flow_summary.data_subtitle, 22)),
            st = escape_xml(&clip(&res.flow_summary.strategy_title, 17)),
            ss = escape_xml(&clip(&res.flow_summary.strategy_subtitle, 22)),
            ot = escape_xml(&clip(&res.flow_summary.order_title, 17)),
            os = escape_xml(&clip(&res.flow_summary.order_subtitle, 22)),
        ),
    };

    let footer_y = h - 94.0;
    let col_step = (w - 96.0) / 4.0;

    format!(
        r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">
  <defs>
    <linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="{ret_color}" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="{ret_color}" stop-opacity="0.0"/>
    </linearGradient>
  </defs>
  <rect width="{w}" height="{h}" fill="{bg}"/>
  <rect x="48" y="36" width="24" height="24" rx="6" fill="#e22621"/>
  <text x="60" y="53" text-anchor="middle" fill="#ffffff" font-size="14" font-weight="700" font-family="ui-sans-serif, system-ui">D</text>
  <text x="82" y="53" fill="{muted}" font-size="14" font-family="ui-sans-serif, system-ui">defiance.so</text>

  <text x="48" y="122" fill="{fg}" font-size="40" font-family="Georgia, serif">{title}</text>
  <text x="48" y="156" fill="{muted}" font-size="15" font-family="ui-sans-serif, system-ui">{desc}</text>

  <text x="{rx}" y="122" text-anchor="end" fill="{ret_color}" font-size="44" font-weight="700" font-family="ui-sans-serif, system-ui">{ret_str}</text>
  <text x="{rx}" y="154" text-anchor="end" fill="{muted}" font-size="15" font-family="ui-sans-serif, system-ui">{end_eq} start {init_eq}</text>

  {flow_svg}

  <text x="{chart_x}" y="{legend_y}" fill="{ret_color}" font-size="13" font-family="ui-sans-serif, system-ui">Backtest {ret_str}</text>
  <text x="{bh_lx}" y="{legend_y}" fill="{muted}" font-size="13" font-family="ui-sans-serif, system-ui">B&amp;H {bh_str}</text>
  <path d="{area_path}" fill="url(#eqFill)"/>
  <path d="{bh_path}" fill="none" stroke="{muted}" stroke-width="1.4" stroke-dasharray="4,4" opacity="0.65"/>
  <path d="{eq_path}" fill="none" stroke="{ret_color}" stroke-width="2.4"/>
  <text x="{chart_x}" y="{date_y}" fill="{muted}" font-size="12" font-family="ui-sans-serif, system-ui">{from_d}</text>
  <text x="{date_rx}" y="{date_y}" text-anchor="end" fill="{muted}" font-size="12" font-family="ui-sans-serif, system-ui">{to_d}</text>

  <line x1="48" y1="{div_y}" x2="{rx}" y2="{div_y}" stroke="{border}" stroke-width="1"/>
  <text x="48" y="{fy1}" fill="{muted}" font-size="13" font-family="ui-sans-serif, system-ui">Max drawdown</text>
  <text x="48" y="{fy2}" fill="{red}" font-size="22" font-weight="600" font-family="ui-sans-serif, system-ui">{dd:.2}%</text>

  <text x="{c2}" y="{fy1}" fill="{muted}" font-size="13" font-family="ui-sans-serif, system-ui">Sharpe ratio</text>
  <text x="{c2}" y="{fy2}" fill="{teal}" font-size="22" font-weight="600" font-family="ui-sans-serif, system-ui">{sharpe}</text>

  <text x="{c3}" y="{fy1}" fill="{muted}" font-size="13" font-family="ui-sans-serif, system-ui">Win rate</text>
  <text x="{c3}" y="{fy2}" fill="{fg}" font-size="22" font-weight="600" font-family="ui-sans-serif, system-ui">{wr_str}</text>

  <text x="{c4}" y="{fy1}" fill="{muted}" font-size="13" font-family="ui-sans-serif, system-ui">Execution</text>
  <text x="{c4}" y="{fy2}" fill="{fg}" font-size="20" font-weight="600" font-family="ui-sans-serif, system-ui">{exec_str}</text>
</svg>"##,
        title = escape_xml(&clip(&res.name, 38)),
        desc = escape_xml(&clip(&res.description, 78)),
        rx = w - 48.0,
        end_eq = escape_xml(&fmt_usd(res.stats.end_equity)),
        init_eq = escape_xml(&fmt_usd(res.stats.initial_cash)),
        legend_y = chart_y - 12.0,
        bh_lx = chart_x + 150.0,
        date_y = chart_y + chart_h + 22.0,
        date_rx = chart_x + chart_w,
        from_d = escape_xml(&short_date(&res.stats.from_iso)),
        to_d = escape_xml(&short_date(&res.stats.to_iso)),
        div_y = footer_y - 22.0,
        fy1 = footer_y + 6.0,
        fy2 = footer_y + 38.0,
        dd = res.stats.max_drawdown_pct,
        sharpe = res
            .stats
            .sharpe
            .map_or_else(|| "—".to_string(), |v| format!("{v:.2}")),
        c2 = 48.0 + col_step,
        c3 = 48.0 + col_step * 2.0,
        c4 = 48.0 + col_step * 3.0,
        exec_str = escape_xml(&clip(&exec_str, 24)),
    )
}

/// Render a standalone HTML backtest report with Quiet Ledger styling and trade tape.
pub fn render_backtest_report_html(
    res: &DataframeBacktestResult,
    options: BacktestHtmlOptions,
) -> String {
    let (bg, surface, border, fg, muted, accent, neg) = match options.theme {
        BacktestCardTheme::Dark => (
            "#0b0c0d", "#121416", "#23272b", "#f3f4f6", "#8c959f", "#2dd4bf", "#f87171",
        ),
        BacktestCardTheme::Paper => (
            "#f6f5f0", "#ffffff", "#dedbd2", "#141414", "#666259", "#0f766e", "#dc2626",
        ),
    };
    let card_svg = render_backtest_card_svg(
        res,
        BacktestCardOptions {
            format: BacktestCardFormat::Landscape16x9,
            theme: options.theme,
        },
    );
    let mut rows_html = String::new();
    for t in &res.trades {
        let side_label = match t.side {
            crate::dataframe::TradeSide::Long => "LONG",
            crate::dataframe::TradeSide::Short => "SHORT",
        };
        let pnl_col = if t.pnl_usd >= 0.0 { accent } else { neg };
        rows_html.push_str(&format!(
            "<tr><td>#{id}</td><td>#{position}</td><td>{side}</td><td>{closed:.2}%</td><td>{lev:.2}x</td><td>{en}</td><td>{ex}</td><td>{ep}</td><td>{xp}</td><td style=\"color:{pnl_col}\">{pnl:+.2}</td><td style=\"color:{pnl_col}\">{rp}</td><td>{fees:.4}</td><td>{fund:+.4}</td><td>{why}</td></tr>\n",
            id = t.id,
            position = t.position_id,
            closed = t.closed_pct,
            fees = t.fees_usd,
            side = side_label,
            lev = t.leverage,
            en = escape_xml(&t.entry_iso),
            ex = escape_xml(&t.exit_iso),
            ep = price(t.entry_price),
            xp = price(t.exit_price),
            pnl = t.pnl_usd,
            rp = fmt_signed_pct(t.return_pct),
            fund = if t.funding_usd.abs() < 0.00005 { 0.0 } else { -t.funding_usd },
            why = escape_xml(&t.trigger_reason),
        ));
    }

    format!(
        r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>{title} | Defiance</title>
<style>
  body {{ margin: 0; background: {bg}; color: {fg}; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; padding: 32px; }}
  .wrap {{ max-width: 1200px; margin: 0 auto; }}
  .card {{ background: {surface}; border: 1px solid {border}; border-radius: 14px; overflow: hidden; margin-bottom: 24px; }}
  .card svg {{ width: 100%; height: auto; display: block; }}
  .kpis {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin-bottom: 24px; }}
  .kpi {{ background: {surface}; border: 1px solid {border}; border-radius: 10px; padding: 14px 16px; }}
  .kpi label {{ display: block; font-size: 12px; color: {muted}; margin-bottom: 6px; }}
  .kpi strong {{ font-size: 20px; font-variant-numeric: tabular-nums; }}
  table {{ width: 100%; border-collapse: collapse; background: {surface}; border: 1px solid {border}; border-radius: 10px; overflow: hidden; font-size: 13px; font-variant-numeric: tabular-nums; }}
  th, td {{ white-space: nowrap; padding: 10px 12px; border-bottom: 1px solid {border}; text-align: left; }}
  th {{ color: {muted}; font-weight: 500; }}
  @media (max-width: 560px) {{
    body {{ padding: 12px; }}
    .kpis {{ grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }}
    .kpi {{ padding: 10px; overflow-wrap: anywhere; }}
    .kpi strong {{ font-size: 16px; }}
  }}
</style>
</head>
<body>
<div class="wrap">
  <div class="card">{card_svg}</div>
  <div class="kpis">
    <div class="kpi"><label>Return</label><strong>{ret}</strong></div>
    <div class="kpi"><label>End Equity</label><strong>{eq}</strong></div>
    <div class="kpi"><label>Max Drawdown</label><strong>{dd:.2}%</strong></div>
    <div class="kpi"><label>Sharpe</label><strong>{sh}</strong></div>
    <div class="kpi"><label>Win Rate</label><strong>{wr}</strong></div>
    <div class="kpi"><label>Avg Leverage</label><strong>{lev}</strong></div>
    <div class="kpi"><label>Total Fees</label><strong>${fees:.2}</strong></div>
    <div class="kpi"><label>Funding P&amp;L</label><strong>${fund:.2}</strong></div>
  </div>
  <div style="overflow-x:auto" role="region" aria-label="Trade tape" tabindex="0"><table>
    <thead><tr><th>Fill</th><th>Position</th><th>Side</th><th>Closed (% of initial)</th><th>Lev</th><th>Entry</th><th>Exit</th><th>Entry Px</th><th>Exit Px</th><th>Net P&amp;L ($)</th><th>Return</th><th>Fees ($)</th><th>Funding P&amp;L ($)</th><th>Reason</th></tr></thead>
    <tbody>
      {rows_html}
    </tbody>
  </table></div>
</div>
</body>
</html>"#,
        title = escape_xml(&res.name),
        ret = fmt_signed_pct(res.stats.return_pct),
        eq = escape_xml(&fmt_usd(res.stats.end_equity)),
        dd = res.stats.max_drawdown_pct,
        sh = res
            .stats
            .sharpe
            .map_or_else(|| "—".to_string(), |v| format!("{v:.2}")),
        wr = res
            .stats
            .win_rate
            .map(|w| format!("{w:.1}%"))
            .unwrap_or_else(|| "—".to_string()),
        lev = res
            .stats
            .avg_leverage
            .map_or_else(|| "—".to_string(), |v| format!("{v:.1}x")),
        fees = res.stats.total_fees_usd,
        fund = if res.stats.total_funding_usd.abs() < 0.005 {
            0.0
        } else {
            -res.stats.total_funding_usd
        },
    )
}
