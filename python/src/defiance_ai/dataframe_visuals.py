"""Defiance Quiet Ledger SVG card (16:9 / 4:5) and standalone interactive HTML report exporters."""
from __future__ import annotations

import html as html_lib
import json
import math
from datetime import datetime
from typing import TYPE_CHECKING, Literal, Sequence

if TYPE_CHECKING:
    from .dataframe import DataframeBacktestResult

_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def _palette(theme: Literal["dark", "paper"]) -> dict[str, str]:
    if theme == "paper":
        return {
            "bg": "#f6f5f0",
            "canvas_bg": "#fbfaf7",
            "node_bg": "#ffffff",
            "node_head": "#eae8e0",
            "dot": "rgba(20,20,19,0.16)",
            "border": "rgba(20,20,19,0.14)",
            "border_strong": "#cfcdc3",
            "text": "#141413",
            "text2": "#3b3a36",
            "muted": "#5c5b57",
            "brand": "#c61c18",
            "on_brand": "#ffffff",
            "pos": "#0c8a68",
            "neg": "#c61c18",
            "pill_ink": "#ffffff",
            "fam_data": "#0c8a68",
            "fam_model": "#b86f12",
            "fam_strat": "#5e4bc9",
            "fam_order": "#141413",
        }
    return {
        "bg": "#000000",
        "canvas_bg": "#08090b",
        "node_bg": "#111216",
        "node_head": "#17191e",
        "dot": "rgba(240,240,238,0.14)",
        "border": "#242424",
        "border_strong": "#555558",
        "text": "#f0f0ee",
        "text2": "#b4b5bc",
        "muted": "#7c7e88",
        "brand": "#de2320",
        "on_brand": "#ffffff",
        "pos": "#49d8bf",
        "neg": "#ffa09c",
        "pill_ink": "#041410",
        "fam_data": "#49d8bf",
        "fam_model": "#e09f3e",
        "fam_strat": "#9085e9",
        "fam_order": "#e9edef",
    }


def _esc(raw: str) -> str:
    return html_lib.escape(raw, quote=True)


def _clip(raw: str, max_chars: int) -> str:
    s = " ".join(raw.split())
    return s if len(s) <= max_chars else s[: max(1, max_chars - 1)].rstrip() + "…"


def _fmt_pct(v: float, digits: int = 2) -> str:
    rounded = round(abs(v), digits)
    if rounded == 0:
        return f"{0:.{digits}f}%"
    sign = "+" if v > 0 else "-"
    return f"{sign}{rounded:.{digits}f}%"


def _fmt_usd(v: float) -> str:
    sign = "-" if v < 0 else ""
    a = abs(v)
    if a >= 1_000_000:
        return f"{sign}${a / 1_000_000:.2f}M"
    return f"{sign}${round(a):,}"


def _fmt_start(cash: float) -> str:
    if cash >= 1000 and cash % 1000 == 0:
        return f"start ${int(cash // 1000)}k"
    return f"start ${round(cash):,}"


def _fmt_date(iso: str, include_year: bool) -> str:
    dt = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    base = f"{_MONTHS[dt.month - 1]} {dt.day}"
    return f"{base}, {dt.year}" if include_year else base


def _downsample(pts: Sequence[tuple[str, float]], max_pts: int = 120) -> list[tuple[str, float]]:
    if len(pts) <= max_pts:
        return list(pts)
    out = [pts[0]]
    step = (len(pts) - 2) / (max_pts - 2)
    for i in range(max_pts - 2):
        s = int(1 + i * step)
        e = min(len(pts) - 1, int(1 + (i + 1) * step))
        prev = out[-1][1]
        best = max(range(s, max(s + 1, e)), key=lambda j: abs(pts[j][1] - prev))
        out.append(pts[best])
    out.append(pts[-1])
    return out


def _sawtooth_path(x: float, y: float, w: float, h: float, r: float = 9.0) -> str:
    base_y = y + h - 5.0
    teeth = max(8, round(w / 12.0))
    step = w / teeth
    parts = [f"M{x + r:.1f} {y:.1f} H{x + w - r:.1f} Q{x + w:.1f} {y:.1f} {x + w:.1f} {y + r:.1f} V{base_y:.1f}"]
    for i in range(teeth, 0, -1):
        parts.append(f"L{x + (i - 0.5) * step:.1f} {y + h:.1f} L{x + (i - 1) * step:.1f} {base_y:.1f}")
    parts.append(f"V{y + r:.1f} Q{x:.1f} {y:.1f} {x + r:.1f} {y:.1f} Z")
    return " ".join(parts)


def _chamfered_path(x: float, y: float, w: float, h: float, c: float = 8.0) -> str:
    return (
        f"M{x + c:.1f} {y:.1f} H{x + w - c:.1f} L{x + w:.1f} {y + c:.1f} V{y + h - c:.1f} "
        f"L{x + w - c:.1f} {y + h:.1f} H{x + c:.1f} L{x:.1f} {y + h - c:.1f} V{y + c:.1f} Z"
    )


def _spark_paths(closes: Sequence[float], x: float, y: float, w: float, h: float) -> tuple[str, str]:
    if len(closes) < 2:
        return "", ""
    n = min(28, len(closes))
    vals = [closes[round((i / (n - 1)) * (len(closes) - 1))] for i in range(n)]
    lo, hi = min(vals), max(vals)
    span = max(1e-9, hi - lo)
    pts = [(x + (i / (len(vals) - 1)) * w, y + h - ((v - lo) / span) * h) for i, v in enumerate(vals)]
    line = " ".join(f"{'M' if i == 0 else 'L'}{px:.1f} {py:.1f}" for i, (px, py) in enumerate(pts))
    area = f"{line} L{pts[-1][0]:.1f} {y + h + 3:.1f} L{pts[0][0]:.1f} {y + h + 3:.1f} Z"
    return line, area


def render_backtest_card_svg(
    result: DataframeBacktestResult,
    *,
    format: Literal["16:9", "4:5"] = "16:9",
    theme: Literal["dark", "paper"] = "dark",
    show_benchmark: bool = True,
    status_label: str = "Custom replay",
) -> str:
    p = _palette(theme)
    portrait = format == "4:5"
    W, H = (720, 900) if portrait else (1200, 675)
    pad_x = 40 if portrait else 42
    cx, cy, cw, ch = (40, 196, 640, 254) if portrait else (42, 184, 548, 382)
    px0, py0, pw, ph = (40, 486, 576, 258) if portrait else (626, 204, 468, 326)
    plot_right = px0 + pw

    hero_color = p["pos"] if result.stats.return_pct >= 0 else p["neg"]
    ret_lbl = _fmt_pct(result.stats.return_pct, 2)
    ret_pill = _fmt_pct(result.stats.return_pct, 1)
    same_year = result.from_iso[:4] == result.through_iso[:4]
    date_range = f"{_fmt_date(result.from_iso, not same_year)} to {_fmt_date(result.through_iso, not same_year)}"

    blocks: list[tuple[str, str, str, str, str]] = [
        ("data", "Data", result.flow["data_title"], result.flow["data_subtitle"], p["fam_data"]),
    ]
    if result.flow.get("model_title"):
        blocks.append(("model", "Model", result.flow["model_title"], result.flow.get("model_subtitle", "Custom model"), p["fam_model"]))
    blocks.append(("strategy", "Strategy", result.flow["strategy_title"], result.flow["strategy_subtitle"], p["fam_strat"]))
    blocks.append(("order", "Order", result.flow["order_title"], result.flow["order_subtitle"], p["fam_order"]))

    col_count = len(blocks)
    inner_w = cw - 36
    col_gap = 14 if col_count >= 4 else 24
    card_w = min(184, (inner_w - col_gap * (col_count - 1)) // col_count)
    total_w = card_w * col_count + col_gap * (col_count - 1)
    start_x = cx + 18 + (inner_w - total_w) // 2

    placed = []
    for idx, (role, hdr, title, sub, col) in enumerate(blocks):
        bh = (132 if portrait else 148) if role == "data" else (108 if portrait else 118)
        bx = start_x + idx * (card_w + col_gap)
        by = cy + (ch - bh) // 2
        placed.append((role, hdr, title, sub, col, bx, by, card_w, bh, by + bh // 2))

    wires = []
    for i in range(len(placed) - 1):
        a, b = placed[i], placed[i + 1]
        x1, y1, x2, y2 = a[5] + a[7], a[9], b[5], b[9]
        dx = max(12.0, (x2 - x1) * 0.5)
        wires.append(f'<path d="M{x1:.1f} {y1:.1f} C{x1 + dx:.1f} {y1:.1f}, {x2 - dx:.1f} {y2:.1f}, {x2:.1f} {y2:.1f}" fill="none" stroke="{b[4]}" stroke-opacity="0.72" stroke-width="1.5" stroke-linecap="round"/>')

    closes = [b.close for b in result.bars]
    blocks_svg = []
    for idx, (role, hdr, title, sub, col, bx, by, bw, bh, mid_y) in enumerate(placed):
        max_t = max(10, int((bw - 22) / 7.0))
        max_s = max(12, int((bw - 22) / 6.0))
        tab = ""
        if role == "data":
            tw = min(54, round(bw * 0.44))
            tab = f'<path d="M{bx} {by + 8} Q{bx} {by - 7} {bx + 8} {by - 7} H{bx + tw} Q{bx + tw + 8} {by - 7} {bx + tw + 11} {by + 1} Z" fill="{p["node_head"]}" stroke="{col}" stroke-opacity="0.42" stroke-width="1"/>'
        if role == "order":
            outline = f'<path d="{_sawtooth_path(bx, by, bw, bh)}" fill="{p["node_bg"]}" stroke="{col}" stroke-opacity="0.32" stroke-width="1"/>'
        elif role == "model":
            outline = f'<path d="{_chamfered_path(bx, by, bw, bh)}" fill="{p["node_bg"]}" stroke="{col}" stroke-opacity="0.52" stroke-width="1"/>'
        else:
            outline = f'<rect x="{bx}" y="{by}" width="{bw}" height="{bh}" rx="9" fill="{p["node_bg"]}" stroke="{col}" stroke-opacity="0.45" stroke-width="1"/>'
        spk_svg = ""
        if role == "data" and bh >= 132:
            sl, sa = _spark_paths(closes, bx + 11, by + bh - 40, bw - 22, 26)
            if sl:
                spk_svg = f'<path d="{sa}" fill="url(#dfSpk)"/><path d="{sl}" fill="none" stroke="{p["fam_data"]}" stroke-width="1.4" stroke-linecap="round"/>'
        in_dot = f'<circle cx="{bx}" cy="{mid_y}" r="3" fill="{col}"/>' if idx > 0 else ""
        out_dot = f'<circle cx="{bx + bw}" cy="{mid_y}" r="3" fill="{col}"/>' if idx < len(placed) - 1 else ""
        blocks_svg.append(
            f'{tab}{outline}<line x1="{bx + 1}" y1="{by + 26}" x2="{bx + bw - 1}" y2="{by + 26}" stroke="{p["border"]}" stroke-width="1"/>'
            f'<circle cx="{bx + 15}" cy="{by + 13}" r="3.5" fill="{col}" fill-opacity="0.85"/>'
            f'<text x="{bx + 26}" y="{by + 16.5}" fill="{p["text2"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="11" font-weight="600">{_esc(hdr)}</text>'
            f'<text x="{bx + 11}" y="{by + 52}" fill="{p["text"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="13" font-weight="700">{_esc(_clip(title, max_t))}</text>'
            f'<text x="{bx + 11}" y="{by + 72}" fill="{p["muted"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="11.5">{_esc(_clip(sub, max_s))}</text>'
            f"{spk_svg}{in_dot}{out_dot}"
        )

    s_pts = _downsample(result.equity_curve, 120)
    b_pts = _downsample(result.benchmark_curve, 120) if show_benchmark else []
    s0 = result.stats.initial_cash
    all_v = [v for _, v in s_pts] + [v for _, v in b_pts] + [s0]
    lo, hi = min(all_v), max(all_v)
    pad = max((hi - lo) * 0.1, s0 * 0.008)
    min_v, max_v = lo - pad, hi + pad
    span_v = max(1e-9, max_v - min_v)

    map_x = lambda i, n: px0 + (i / max(1, n - 1)) * pw
    map_y = lambda v: py0 + ph - ((v - min_v) / span_v) * ph
    sc = [(map_x(i, len(s_pts)), map_y(v)) for i, (_, v) in enumerate(s_pts)]
    s_line = " ".join(f"{'M' if i == 0 else 'L'}{x:.1f} {y:.1f}" for i, (x, y) in enumerate(sc))
    s_area = f"{s_line} L{sc[-1][0]:.1f} {py0 + ph:.1f} L{sc[0][0]:.1f} {py0 + ph:.1f} Z"
    b_line = " ".join(f"{'M' if i == 0 else 'L'}{map_x(i, len(b_pts)):.1f} {map_y(v):.1f}" for i, (_, v) in enumerate(b_pts)) if len(b_pts) >= 2 else ""
    end_x, end_y = sc[-1]
    pill_y = max(py0 + 12, min(py0 + ph - 12, end_y))
    base_y = map_y(s0)

    max_abs = max(abs((max_v - s0) / s0 * 100), abs((min_v - s0) / s0 * 100))
    tdig = 0 if max_abs >= 20 else 1
    y_ticks = []
    for i in range(5):
        frac = i / 4.0
        val = max_v - frac * (max_v - min_v)
        pct = ((val - s0) / s0) * 100.0
        y = py0 + frac * ph
        lbl = "0%" if abs(pct) < 0.05 else _fmt_pct(pct, tdig)
        y_ticks.append(
            f'<line x1="{px0}" y1="{y:.1f}" x2="{plot_right}" y2="{y:.1f}" stroke="{p["border"]}" stroke-opacity="0.8" stroke-dasharray="2 4" stroke-width="1"/>'
            f'<text x="{plot_right + 10}" y="{y + 4:.1f}" fill="{p["muted"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="11">{lbl}</text>'
        )

    mid_iso = s_pts[len(s_pts) // 2][0]
    d0 = _fmt_date(result.from_iso, not same_year)
    d1 = _fmt_date(mid_iso, False)
    d2 = _fmt_date(result.through_iso, not same_year)

    foot_y = 798 if portrait else 592
    col_w = (W - pad_x * 2) / 4.0
    stat_items = [
        ("Max drawdown", f"{result.stats.max_drawdown_pct:.2f}%", p["neg"] if result.stats.max_drawdown_pct > 20 else p["text"]),
        ("Sharpe ratio", f"{result.stats.sharpe:.2f}" if result.stats.sharpe is not None else "-", p["pos"] if result.stats.sharpe and result.stats.sharpe > 0 else p["text"]),
        ("Win rate", f"{math.floor(result.stats.win_rate_pct + 0.5)}%" if result.stats.win_rate_pct is not None else "-", p["text"]),
        ("Closed trades", str(result.stats.closed_trades), p["text"]),
    ]
    stats_svg = "".join(
        f'<text x="{pad_x + i * col_w:.1f}" y="{foot_y + 26}" fill="{p["muted"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="11.5">{_esc(k)}</text>'
        f'<text x="{pad_x + i * col_w:.1f}" y="{foot_y + 54}" fill="{c}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="20" font-weight="600">{_esc(v)}</text>'
        for i, (k, v, c) in enumerate(stat_items)
    )
    status_x = W - pad_x - len(date_range) * 5.8 - 18
    bench_leg = (
        f'<g transform="translate(154,0)"><line x1="0" y1="0" x2="12" y2="0" stroke="{p["muted"]}" stroke-width="1.5" stroke-dasharray="3 3"/>'
        f'<text x="18" y="4" fill="{p["muted"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="11.5">B&amp;H {_esc(_fmt_pct(result.stats.buy_hold_pct))}</text></g>'
        if b_line else ""
    )
    sep = f'<line x1="{pad_x}" y1="468" x2="{W - pad_x}" y2="468" stroke="{p["border"]}" stroke-width="1"/>' if portrait else f'<line x1="608" y1="184" x2="608" y2="566" stroke="{p["border"]}" stroke-width="1"/>'

    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W * 2}" height="{H * 2}" viewBox="0 0 {W} {H}" role="img" aria-label="{_esc(result.name)} {_esc(ret_lbl)}">
  <title>{_esc(result.name)} Defiance</title>
  <defs>
    <pattern id="dfDots" width="17" height="17" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="0.95" fill="{p["dot"]}"/></pattern>
    <linearGradient id="dfEq" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="{hero_color}" stop-opacity="{"0.18" if theme == "paper" else "0.24"}"/><stop offset="82%" stop-color="{hero_color}" stop-opacity="0.02"/><stop offset="100%" stop-color="{hero_color}" stop-opacity="0"/></linearGradient>
    <linearGradient id="dfSpk" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="{p["fam_data"]}" stop-opacity="{"0.22" if theme == "paper" else "0.3"}"/><stop offset="100%" stop-color="{p["fam_data"]}" stop-opacity="0"/></linearGradient>
    <radialGradient id="dfVig" cx="50%" cy="50%" r="68%"><stop offset="52%" stop-color="{p["canvas_bg"]}" stop-opacity="0"/><stop offset="100%" stop-color="{p["bg"]}" stop-opacity="{"0.32" if theme == "paper" else "0.72"}"/></radialGradient>
    <clipPath id="dfClip"><rect x="{cx}" y="{cy}" width="{cw}" height="{ch}" rx="12"/></clipPath>
  </defs>
  <rect width="{W}" height="{H}" rx="16" fill="{p["bg"]}"/>
  <rect x="0.5" y="0.5" width="{W - 1}" height="{H - 1}" rx="15.5" fill="none" stroke="{p["border"]}" stroke-width="1"/>
  <g transform="translate({pad_x},28)">
    <rect width="26" height="26" rx="6" fill="{p["brand"]}"/>
    <svg x="0" y="0" width="26" height="26" viewBox="0 0 64 64"><path d="M16.5 14.5H34A17.5 17.5 0 0 1 34 49.5H16.5V42H34A10 10 0 0 0 34 22H16.5Z" fill="{p["on_brand"]}"/><rect x="16.5" y="25.5" width="8.5" height="13" fill="{p["on_brand"]}"/></svg>
    <text x="36" y="17.5" fill="{p["text2"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="13.5" font-weight="600">defiance.so</text>
  </g>
  <text x="{W - pad_x}" y="45" text-anchor="end" fill="{p["muted"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="12.5">{_esc(date_range)}</text>
  <g transform="translate({status_x:.1f},41)">
    <text x="0" y="4" text-anchor="end" fill="{p["text2"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="12.5" font-weight="600">{_esc(status_label)}</text>
    <circle cx="{-(len(status_label) * 5.6 + 9):.1f}" cy="0" r="3.2" fill="{p["muted"]}"/>
  </g>
  <text x="{pad_x}" y="112" fill="{p["text"]}" font-family="Newsreader, Iowan Old Style, Georgia, serif" font-size="{35 if portrait else 38}" font-weight="400" letter-spacing="-0.7">{_esc(_clip(result.name, 26 if portrait else 36))}</text>
  <text x="{pad_x}" y="144" fill="{p["text2"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="14">{_esc(_clip(result.description, 58 if portrait else 78))}</text>
  <text x="{W - pad_x}" y="116" text-anchor="end" fill="{hero_color}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="{46 if portrait else 50}" font-weight="700" letter-spacing="-1.4">{_esc(ret_lbl)}</text>
  <text x="{W - pad_x}" y="144" text-anchor="end" fill="{p["text"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="15.5" font-weight="600">{_esc(_fmt_usd(result.stats.end_equity))}<tspan fill="{p["muted"]}" font-size="12.5" font-weight="400">  {_esc(_fmt_start(s0))}</tspan></text>
  <rect x="{cx}" y="{cy}" width="{cw}" height="{ch}" rx="12" fill="{p["canvas_bg"]}" stroke="{p["border"]}" stroke-width="1"/>
  <g clip-path="url(#dfClip)"><rect x="{cx}" y="{cy}" width="{cw}" height="{ch}" fill="url(#dfDots)"/><rect x="{cx}" y="{cy}" width="{cw}" height="{ch}" fill="url(#dfVig)"/>{"".join(wires)}{"".join(blocks_svg)}</g>
  {sep}
  <g transform="translate({px0},{py0 - 16})"><line x1="0" y1="0" x2="12" y2="0" stroke="{hero_color}" stroke-width="2" stroke-linecap="round"/><text x="18" y="4" fill="{p["text2"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="12" font-weight="600">Backtest<tspan fill="{hero_color}">  {_esc(ret_lbl)}</tspan></text>{bench_leg}</g>
  {"".join(y_ticks)}
  <line x1="{px0}" y1="{base_y:.1f}" x2="{plot_right}" y2="{base_y:.1f}" stroke="{p["border_strong"]}" stroke-opacity="0.65" stroke-dasharray="4 4" stroke-width="1"/>
  <path d="{s_area}" fill="url(#dfEq)"/>
  {f'<path d="{b_line}" fill="none" stroke="{p["muted"]}" stroke-opacity="0.65" stroke-width="1.4" stroke-dasharray="4 4" stroke-linejoin="round"/>' if b_line else ""}
  <line x1="{px0}" y1="{end_y:.1f}" x2="{plot_right}" y2="{end_y:.1f}" stroke="{hero_color}" stroke-opacity="0.42" stroke-dasharray="3 4" stroke-width="1"/>
  <path d="{s_line}" fill="none" stroke="{hero_color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
  <circle cx="{end_x:.1f}" cy="{end_y:.1f}" r="8" fill="{hero_color}" fill-opacity="0.18"/>
  <circle cx="{end_x:.1f}" cy="{end_y:.1f}" r="3.8" fill="{hero_color}"/>
  <rect x="{plot_right + 6}" y="{pill_y - 11:.1f}" width="54" height="22" rx="5" fill="{hero_color}"/>
  <text x="{plot_right + 33}" y="{pill_y + 4:.1f}" text-anchor="middle" fill="{p["pill_ink"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="11" font-weight="700">{_esc(ret_pill)}</text>
  <text x="{px0}" y="{py0 + ph + 24}" fill="{p["muted"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="11">{_esc(d0)}</text>
  <text x="{px0 + pw / 2:.1f}" y="{py0 + ph + 24}" text-anchor="middle" fill="{p["muted"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="11">{_esc(d1)}</text>
  <text x="{plot_right}" y="{py0 + ph + 24}" text-anchor="end" fill="{p["muted"]}" font-family="DIN 2014, -apple-system, Arial, sans-serif" font-size="11">{_esc(d2)}</text>
  <line x1="{pad_x}" y1="{foot_y}" x2="{W - pad_x}" y2="{foot_y}" stroke="{p["border"]}" stroke-width="1"/>
  {stats_svg}
</svg>'''


def render_backtest_report_html(
    result: DataframeBacktestResult,
    *,
    theme: Literal["dark", "paper"] = "dark",
    title: str | None = None,
) -> str:
    p = _palette(theme)
    heading = title or result.name
    card16 = render_backtest_card_svg(result, format="16:9", theme=theme)
    card45 = render_backtest_card_svg(result, format="4:5", theme=theme)
    safe_json = lambda v: json.dumps(v).replace("<", "\\u003c")

    def stamp(iso: str) -> str:
        return iso.replace("T", " ").removesuffix("Z")

    bars_data = [[stamp(b.iso), b.open, b.high, b.low, b.close] for b in result.bars[-240:]]
    trades_data = [
        {
            "id": t.id,
            "side": t.side,
            "isPartial": t.is_partial,
            "closedPct": t.closed_pct,
            "leverage": t.leverage,
            "entryIso": stamp(t.entry_iso),
            "exitIso": stamp(t.exit_iso),
            "entryPrice": t.entry_price,
            "exitPrice": t.exit_price,
            "pnlUsd": round(t.pnl_usd, 2),
            "returnPct": round(t.return_pct, 2),
            "fundingUsd": round(t.funding_usd, 2),
            "holdBars": t.hold_bars,
            "exitReason": t.exit_reason,
            "triggerReason": t.trigger_reason,
        }
        for t in result.trades
    ]
    folds_html = ""
    if result.walk_forward_folds:
        rows = "".join(
            f'<tr><td>Fold {f.fold}</td><td class="muted">{_esc(f.from_iso[:10])} to {_esc(f.through_iso[:10])}</td>'
            f'<td class="num {"pos" if f.return_pct >= 0 else "neg"}">{_esc(_fmt_pct(f.return_pct))}</td>'
            f'<td class="num muted">{_esc(_fmt_pct(f.buy_hold_pct))}</td><td class="num">{f.max_drawdown_pct:.2f}%</td>'
            f'<td class="num">{f"{f.sharpe:.2f}" if f.sharpe is not None else "-"}</td><td class="num">{f.trades}</td>'
            f'<td class="num">{f"{math.floor(f.win_rate_pct + 0.5)}%" if f.win_rate_pct is not None else "-"}</td></tr>'
            for f in result.walk_forward_folds
        )
        folds_html = f'<section class="panel"><div class="panel-head"><h2>Walk-forward folds</h2><span class="meta">{len(result.walk_forward_folds)} equal splits</span></div><div class="table-wrap"><table><thead><tr><th>Fold</th><th>Window</th><th class="num">Return</th><th class="num">Buy &amp; Hold</th><th class="num">Max drawdown</th><th class="num">Sharpe</th><th class="num">Trades</th><th class="num">Win rate</th></tr></thead><tbody>{rows}</tbody></table></div></section>'

    def _trade_row(t: dict) -> str:
        side_lbl = "Long" if t["side"] == "long" else "Short"
        lev_txt = f" {t['leverage']:g}x" if t["leverage"] > 1.05 else ""
        part_txt = f' <span class="muted">{round(t["closedPct"], 2):g}%</span>' if t["closedPct"] < 99.999999 else ""
        ret_cls = "pos" if t["returnPct"] >= 0 else "neg"
        pnl_cls = "pos" if t["pnlUsd"] >= 0 else "neg"
        pnl_sign = "+" if t["pnlUsd"] >= 0 else "-"
        return (
            f'<tr><td class="muted">#{t["id"]}</td>'
            f'<td><span class="side-tag {t["side"]}">{side_lbl}{lev_txt}</span>{part_txt}</td>'
            f'<td class="muted">{_esc(t["entryIso"])}</td><td class="muted">{_esc(t["exitIso"])}</td>'
            f'<td class="num">{t["entryPrice"]:,.10g}</td><td class="num">{t["exitPrice"]:,.10g}</td>'
            f'<td class="num {ret_cls}">{_esc(_fmt_pct(t["returnPct"]))}</td>'
            f'<td class="num {pnl_cls}">{pnl_sign}${abs(t["pnlUsd"]):.2f}</td>'
            f'<td class="num muted">{t["holdBars"]}</td><td class="muted">{_esc(t["triggerReason"])}</td>'
            f'<td class="muted">{_esc(t["exitReason"].replace("_", " "))}</td></tr>'
        )

    trade_rows = "".join(_trade_row(t) for t in reversed(trades_data[-200:])) or '<tr><td colspan="11" class="muted" style="text-align:center;padding:24px;">No closed trades on this window</td></tr>'

    s = result.stats
    position_rate = (
        f'<div class="kpi"><span class="kpi-k">Position win rate</span><span class="kpi-v">{math.floor(s.position_win_rate_pct + 0.5)}%</span></div>'
        if s.partial_exits and s.position_win_rate_pct is not None else ""
    )
    trade_count = ("Latest 200 of " if len(trades_data) > 200 else "") + str(len(trades_data))
    funding_kpi = (
        f'<div class="kpi"><span class="kpi-k">Net funding</span><span class="kpi-v {"neg" if s.total_funding_usd > 0 else "pos"}">{"-" if s.total_funding_usd > 0 else "+"}${abs(s.total_funding_usd):.2f}</span></div>'
        if abs(s.total_funding_usd) >= 0.01
        else ""
    )
    lev_kpi = (
        f'<div class="kpi"><span class="kpi-k">Avg leverage</span><span class="kpi-v">{s.avg_leverage:.1f}x</span></div>'
        if s.avg_leverage is not None and s.avg_leverage > 1.05
        else ""
    )
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>{_esc(heading)} Defiance Backtest</title>
<style>
:root{{--bg:{p["bg"]};--surface:{p["node_bg"]};--inset:{p["canvas_bg"]};--border:{p["border"]};--text:{p["text"]};--text2:{p["text2"]};--muted:{p["muted"]};--pos:{p["pos"]};--neg:{p["neg"]};--brand:{p["brand"]};--serif:'Newsreader','Iowan Old Style',Georgia,serif;--sans:'DIN 2014',-apple-system,BlinkMacSystemFont,Arial,sans-serif;}}
*{{box-sizing:border-box;margin:0;padding:0;}}body{{background:var(--bg);color:var(--text);font-family:var(--sans);padding:28px 24px 64px;-webkit-font-smoothing:antialiased;}}
.shell{{max-width:1180px;margin:0 auto;display:flex;flex-direction:column;gap:22px;}}.topbar{{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;border-bottom:1px solid var(--border);padding-bottom:18px;}}
.brand{{display:inline-flex;align-items:center;gap:10px;font-size:13px;color:var(--text2);font-weight:600;}}.brand-d{{width:24px;height:24px;border-radius:6px;background:var(--brand);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;}}
.hero{{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;flex-wrap:wrap;}}.hero h1{{font-family:var(--serif);font-size:38px;font-weight:400;letter-spacing:-.025em;line-height:1.08;}}.hero p{{color:var(--text2);font-size:14px;margin-top:8px;max-width:680px;line-height:1.5;}}
.hero-right{{text-align:right;font-variant-numeric:tabular-nums;}}.hero-ret{{font-size:46px;font-weight:700;letter-spacing:-.03em;line-height:1;}}.hero-eq{{margin-top:6px;font-size:15px;color:var(--text2);}}
.pos{{color:var(--pos);}}.neg{{color:var(--neg);}}.muted{{color:var(--muted);}}.num{{text-align:right;font-variant-numeric:tabular-nums;}}
.kpi-strip{{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:16px;border-top:1px solid var(--border);border-bottom:1px solid var(--border);padding:18px 0;}}.kpi{{display:flex;flex-direction:column;gap:4px;}}.kpi-k{{font-size:11.5px;color:var(--muted);}}.kpi-v{{font-size:20px;font-weight:600;font-variant-numeric:tabular-nums;}}
.panel{{border:1px solid var(--border);border-radius:14px;background:var(--inset);overflow:hidden;}}.panel-head{{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;border-bottom:1px solid var(--border);flex-wrap:wrap;}}.panel-head h2{{font-size:14px;font-weight:600;}}.meta{{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums;}}
.controls{{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}}.seg{{display:inline-flex;border:1px solid var(--border);border-radius:8px;padding:2px;background:var(--surface);gap:2px;}}.seg button,.btn{{border:1px solid transparent;background:transparent;color:var(--text2);font-family:var(--sans);font-size:12px;font-weight:500;padding:5px 11px;border-radius:6px;cursor:pointer;}}.seg button.active{{background:var(--bg);color:var(--text);border-color:var(--border);}}.btn{{border-color:var(--border);background:var(--surface);color:var(--text);}}.btn-primary{{background:var(--brand);color:#fff;border-color:var(--brand);}}
.card-stage{{padding:18px;display:flex;justify-content:center;background:var(--bg);}}.card-stage svg{{width:100%;max-width:1080px;height:auto;display:block;border-radius:12px;}}.card-stage.is-portrait svg{{max-width:520px;}}
.canvas-box{{position:relative;padding:14px 18px 18px;}}.canvas-box canvas{{width:100%;height:290px;display:block;}}.tooltip{{position:absolute;top:18px;left:24px;font-size:12px;color:var(--text2);font-variant-numeric:tabular-nums;pointer-events:none;}}
.table-wrap{{overflow-x:auto;}}table{{width:100%;border-collapse:collapse;font-size:12.5px;}}th{{text-align:left;font-weight:500;color:var(--muted);padding:10px 14px;border-bottom:1px solid var(--border);white-space:nowrap;}}td{{padding:10px 14px;border-bottom:1px solid var(--border);white-space:nowrap;}}tr:last-child td{{border-bottom:0;}}
.side-tag{{display:inline-block;padding:2px 7px;border-radius:4px;font-size:11px;font-weight:600;}}.side-tag.long{{color:var(--pos);background:rgba(73,216,191,0.12);}}.side-tag.short{{color:var(--neg);background:rgba(255,160,156,0.12);}}
</style></head><body><div class="shell">
<div class="topbar"><div class="brand"><span class="brand-d">D</span><span>defiance.so</span></div><span class="meta">{_esc(result.pair)} {_esc(result.interval)} {_esc(result.from_iso[:10])} to {_esc(result.through_iso[:10])}</span></div>
<div class="hero"><div><h1>{_esc(heading)}</h1><p>{_esc(result.description)}</p></div><div class="hero-right"><div class="hero-ret {"pos" if s.return_pct >= 0 else "neg"}">{_esc(_fmt_pct(s.return_pct))}</div><div class="hero-eq">{_esc(_fmt_usd(s.end_equity))} ({_esc(_fmt_start(s.initial_cash))})</div></div></div>
<div class="kpi-strip"><div class="kpi"><span class="kpi-k">Buy &amp; Hold</span><span class="kpi-v {"pos" if s.buy_hold_pct >= 0 else "neg"}">{_esc(_fmt_pct(s.buy_hold_pct))}</span></div><div class="kpi"><span class="kpi-k">Max drawdown</span><span class="kpi-v">{s.max_drawdown_pct:.2f}%</span></div><div class="kpi"><span class="kpi-k">Sharpe ratio</span><span class="kpi-v">{f"{s.sharpe:.2f}" if s.sharpe is not None else "-"}</span></div><div class="kpi"><span class="kpi-k">Profit factor</span><span class="kpi-v">{f"{s.profit_factor:.2f}" if s.profit_factor is not None else "-"}</span></div><div class="kpi"><span class="kpi-k">Win rate</span><span class="kpi-v">{f"{math.floor(s.win_rate_pct + 0.5)}%" if s.win_rate_pct is not None else "-"}</span></div>{position_rate}<div class="kpi"><span class="kpi-k">Closed trades</span><span class="kpi-v">{s.closed_trades}</span></div><div class="kpi"><span class="kpi-k">Fees paid</span><span class="kpi-v">${s.total_fees_usd:.2f}</span></div>{funding_kpi}{lev_kpi}</div>
<section class="panel"><div class="panel-head"><h2>Shareable strategy card</h2><div class="controls"><div class="seg" id="fmtSeg"><button type="button" class="active" data-fmt="16:9">16:9 X</button><button type="button" data-fmt="4:5">4:5 Mobile</button></div><button type="button" class="btn" id="dlSvg">Download SVG</button><button type="button" class="btn btn-primary" id="dlPng">Download 2x PNG</button></div></div><div class="card-stage" id="cardStage">{card16}</div></section>
<section class="panel"><div class="panel-head"><h2>Price &amp; trade markers</h2><span class="meta">{_esc(result.pair)} ({len(bars_data)} bars shown)</span></div><div class="canvas-box"><div class="tooltip" id="priceTip">Hover chart to inspect bars</div><canvas id="priceCanvas"></canvas></div></section>
{folds_html}
<section class="panel"><div class="panel-head"><h2>Trade tape</h2><span class="meta">{trade_count} closed trades</span></div><div class="table-wrap"><table><thead><tr><th>#</th><th>Side</th><th>Entry</th><th>Exit</th><th class="num">Entry px</th><th class="num">Exit px</th><th class="num">Return</th><th class="num">PnL</th><th class="num">Bars</th><th>Trigger</th><th>Exit</th></tr></thead><tbody>{trade_rows}</tbody></table></div></section>
</div><script>
const C16={safe_json(card16)},C45={safe_json(card45)},BARS={safe_json(bars_data)},TRADES={safe_json(trades_data)},POS={safe_json(p["pos"])},NEG={safe_json(p["neg"])},BRD={safe_json(p["border"])},MUT={safe_json(p["muted"])};
let fmt='16:9';const stg=document.getElementById('cardStage');
document.getElementById('fmtSeg').addEventListener('click',e=>{{const b=e.target.closest('button[data-fmt]');if(!b)return;fmt=b.dataset.fmt;document.querySelectorAll('#fmtSeg button').forEach(x=>x.classList.toggle('active',x===b));stg.classList.toggle('is-portrait',fmt==='4:5');stg.innerHTML=fmt==='4:5'?C45:C16;}});
const curSvg=()=>fmt==='4:5'?C45:C16;
document.getElementById('dlSvg').addEventListener('click',()=>{{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([curSvg()],{{type:'image/svg+xml'}}));a.download='defiance-backtest-'+fmt.replace(':','x')+'.svg';a.click();}});
document.getElementById('dlPng').addEventListener('click',()=>{{const w=fmt==='4:5'?1440:2400,h=fmt==='4:5'?1800:1350,u=URL.createObjectURL(new Blob([curSvg()],{{type:'image/svg+xml'}})),img=new Image();img.onload=()=>{{const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h);c.toBlob(b=>{{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='defiance-backtest-'+fmt.replace(':','x')+'.png';a.click();}},'image/png');URL.revokeObjectURL(u);}};img.src=u;}});
function draw(hiIdx){{const cv=document.getElementById('priceCanvas'),dpr=window.devicePixelRatio||1,rc=cv.getBoundingClientRect();cv.width=Math.max(300,Math.round(rc.width*dpr));cv.height=Math.round(290*dpr);const ctx=cv.getContext('2d');ctx.scale(dpr,dpr);const W=rc.width,H=290,pL=8,pR=64,pT=26,pB=24,pw=W-pL-pR,ph=H-pT-pB;ctx.clearRect(0,0,W,H);if(!BARS.length)return;let lo=1e18,hi=-1e18;for(const b of BARS){{lo=Math.min(lo,b[3]);hi=Math.max(hi,b[2]);}}const sp=Math.max(1e-9,hi-lo);lo-=sp*.06;hi+=sp*.06;const yOf=v=>pT+((hi-v)/(hi-lo))*ph,step=pw/Math.max(1,BARS.length),cw=Math.max(1.5,Math.min(8,step*.65));ctx.strokeStyle=BRD;ctx.fillStyle=MUT;ctx.font='11px DIN 2014,Arial,sans-serif';for(let i=0;i<=4;i++){{const y=pT+(i/4)*ph,v=hi-(i/4)*(hi-lo);ctx.beginPath();ctx.setLineDash([2,4]);ctx.moveTo(pL,y);ctx.lineTo(W-pR,y);ctx.stroke();ctx.setLineDash([]);ctx.fillText(Math.abs(v)<.01?v.toExponential(2):Number(v.toPrecision(6)).toString(),W-pR+8,y+4);}}BARS.forEach((b,i)=>{{const x=pL+i*step+step*.5,up=b[4]>=b[1];ctx.strokeStyle=up?POS:NEG;ctx.fillStyle=up?POS:NEG;ctx.beginPath();ctx.moveTo(x,yOf(b[2]));ctx.lineTo(x,yOf(b[3]));ctx.stroke();ctx.fillRect(x-cw/2,Math.min(yOf(b[1]),yOf(b[4])),cw,Math.max(1.5,Math.abs(yOf(b[4])-yOf(b[1]))));}});const byIso=new Map(BARS.map((b,i)=>[b[0],i]));for(const t of TRADES){{const xi=byIso.get(t.exitIso);if(xi!==undefined){{ctx.fillStyle=t.pnlUsd>=0?POS:NEG;ctx.beginPath();ctx.arc(pL+(xi+.5)*step,yOf(t.exitPrice),3,0,2*Math.PI);ctx.fill();}}const ei=byIso.get(t.entryIso);if(ei!==undefined){{const x=pL+ei*step+step*.5,y=yOf(t.entryPrice);ctx.fillStyle=t.side==='long'?POS:NEG;ctx.beginPath();if(t.side==='long'){{ctx.moveTo(x,y+4);ctx.lineTo(x-5,y+12);ctx.lineTo(x+5,y+12);}}else{{ctx.moveTo(x,y-4);ctx.lineTo(x-5,y-12);ctx.lineTo(x+5,y-12);}}ctx.closePath();ctx.fill();}}}}if(typeof hiIdx==='number'&&BARS[hiIdx]){{const b=BARS[hiIdx],x=pL+hiIdx*step+step*.5;ctx.strokeStyle=MUT;ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(x,pT);ctx.lineTo(x,H-pB);ctx.stroke();ctx.setLineDash([]);document.getElementById('priceTip').textContent=b[0]+'   O '+Number(b[1].toPrecision(9))+'   H '+Number(b[2].toPrecision(9))+'   L '+Number(b[3].toPrecision(9))+'   C '+Number(b[4].toPrecision(9));}}}}
document.getElementById('priceCanvas').addEventListener('mousemove',e=>{{const r=e.target.getBoundingClientRect();draw(Math.max(0,Math.min(BARS.length-1,Math.floor(((e.clientX-r.left-8)/Math.max(1,r.width-72))*BARS.length))));}});window.addEventListener('resize',()=>draw());draw();
</script></body></html>"""
