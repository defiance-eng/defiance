/**
 * Defiance Quiet Ledger aesthetics for custom dataframe backtests:
 * - Strategy-first Proposal 4 shareable SVG cards (16:9 X landscape 2400x1350 and 4:5 mobile portrait 1440x1800)
 * - Standalone interactive HTML report with embedded SVG share cards (SVG/PNG export), interactive candlestick + trade-marker price chart, hover tooltips, walk-forward folds, and trade tape
 */

import type { DataframeBacktestResult } from "./dataframe.js";

export type BacktestCardFormat = "16:9" | "4:5";
export type BacktestCardTheme = "dark" | "paper";

export interface BacktestCardOptions {
  /** Aspect format: `"16:9"` (1200x675 -> 2400x1350 @2x) or `"4:5"` (720x900 -> 1440x1800 @2x). Default `"16:9"`. */
  format?: BacktestCardFormat;
  /** Visual theme: `"dark"` (pure obsidian #000000) or `"paper"` (archival warm light #f6f5f0). Default `"dark"`. */
  theme?: BacktestCardTheme;
  /** Overlay the dashed Buy & Hold benchmark curve (default `true`). */
  showBenchmark?: boolean;
  /** Override top-right status label (default `"Custom replay"`). */
  statusLabel?: string;
}

export interface BacktestHtmlOptions {
  theme?: BacktestCardTheme;
  title?: string;
}

type Palette = {
  bg: string;
  canvasBg: string;
  nodeBg: string;
  nodeHeaderBg: string;
  dot: string;
  border: string;
  borderStrong: string;
  text: string;
  text2: string;
  muted: string;
  brand: string;
  onBrand: string;
  positive: string;
  negative: string;
  pillInk: string;
  famData: string;
  famModel: string;
  famStrategy: string;
  famOrder: string;
};

function getPalette(theme: BacktestCardTheme): Palette {
  if (theme === "paper") {
    return {
      bg: "#f6f5f0",
      canvasBg: "#fbfaf7",
      nodeBg: "#ffffff",
      nodeHeaderBg: "#eae8e0",
      dot: "rgba(20,20,19,0.16)",
      border: "rgba(20,20,19,0.14)",
      borderStrong: "#cfcdc3",
      text: "#141413",
      text2: "#3b3a36",
      muted: "#5c5b57",
      brand: "#c61c18",
      onBrand: "#ffffff",
      positive: "#0c8a68",
      negative: "#c61c18",
      pillInk: "#ffffff",
      famData: "#0c8a68",
      famModel: "#b86f12",
      famStrategy: "#5e4bc9",
      famOrder: "#141413",
    };
  }
  return {
    bg: "#000000",
    canvasBg: "#08090b",
    nodeBg: "#111216",
    nodeHeaderBg: "#17191e",
    dot: "rgba(240,240,238,0.14)",
    border: "#242424",
    borderStrong: "#555558",
    text: "#f0f0ee",
    text2: "#b4b5bc",
    muted: "#7c7e88",
    brand: "#de2320",
    onBrand: "#ffffff",
    positive: "#49d8bf",
    negative: "#ffa09c",
    pillInk: "#041410",
    famData: "#49d8bf",
    famModel: "#e09f3e",
    famStrategy: "#9085e9",
    famOrder: "#e9edef",
  };
}

function esc(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function clip(raw: string, maxChars: number): string {
  const s = raw.replace(/\s+/g, " ").trim();
  return s.length <= maxChars ? s : `${s.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

function fmtSignedPct(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return "0.00%";
  const rounded = Number(Math.abs(v).toFixed(digits));
  if (rounded === 0) return `${(0).toFixed(digits)}%`;
  const sign = v > 0 ? "+" : "-";
  return `${sign}${rounded.toFixed(digits)}%`;
}

function fmtUsdShort(v: number): string {
  if (!Number.isFinite(v)) return "$0";
  const sign = v < 0 ? "-" : "";
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  return `${sign}$${Math.round(abs).toLocaleString("en-US")}`;
}

function fmtStartShort(cash: number): string {
  if (cash >= 1000 && cash % 1000 === 0) return `start $${cash / 1000}k`;
  return `start $${Math.round(cash).toLocaleString("en-US")}`;
}

function fmtRangeDate(iso: string, includeYear: boolean): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const d = new Date(ts);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const base = `${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
  return includeYear ? `${base}, ${d.getUTCFullYear()}` : base;
}

function downsample(points: [string, number][], maxPoints = 120): [string, number][] {
  if (points.length <= maxPoints) return points;
  const out: [string, number][] = [points[0]];
  const step = (points.length - 2) / (maxPoints - 2);
  for (let i = 0; i < maxPoints - 2; i++) {
    const start = Math.floor(1 + i * step);
    const end = Math.min(points.length - 1, Math.floor(1 + (i + 1) * step));
    let best = start;
    let bestDev = -1;
    const prev = out[out.length - 1][1];
    for (let j = start; j < end; j++) {
      const dev = Math.abs(points[j][1] - prev);
      if (dev > bestDev) {
        bestDev = dev;
        best = j;
      }
    }
    out.push(points[best]);
  }
  out.push(points[points.length - 1]);
  return out;
}

function sawtoothReceiptPath(x: number, y: number, w: number, h: number, r = 9): string {
  const toothH = 5;
  const baseY = y + h - toothH;
  const teeth = Math.max(8, Math.round(w / 12));
  const step = w / teeth;
  let d = `M${(x + r).toFixed(1)} ${y.toFixed(1)} H${(x + w - r).toFixed(1)} Q${(x + w).toFixed(1)} ${y.toFixed(1)} ${(x + w).toFixed(1)} ${(y + r).toFixed(1)} V${baseY.toFixed(1)}`;
  for (let i = teeth; i > 0; i--) {
    d += ` L${(x + (i - 0.5) * step).toFixed(1)} ${(y + h).toFixed(1)} L${(x + (i - 1) * step).toFixed(1)} ${baseY.toFixed(1)}`;
  }
  d += ` V${(y + r).toFixed(1)} Q${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)} Z`;
  return d;
}

function chamferedModelPath(x: number, y: number, w: number, h: number, c = 8): string {
  return `M${(x + c).toFixed(1)} ${y.toFixed(1)} H${(x + w - c).toFixed(1)} L${(x + w).toFixed(1)} ${(y + c).toFixed(1)} V${(y + h - c).toFixed(1)} L${(x + w - c).toFixed(1)} ${(y + h).toFixed(1)} H${(x + c).toFixed(1)} L${x.toFixed(1)} ${(y + h - c).toFixed(1)} V${(y + c).toFixed(1)} Z`;
}

function sparkPaths(closes: number[], x: number, y: number, w: number, h: number): { line: string; area: string } {
  if (closes.length < 2) return { line: "", area: "" };
  const sampleCount = Math.min(28, closes.length);
  const vals: number[] = [];
  for (let i = 0; i < sampleCount; i++) {
    vals.push(closes[Math.round((i / (sampleCount - 1)) * (closes.length - 1))]);
  }
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = Math.max(1e-9, max - min);
  const pts = vals.map((v, i) => [x + (i / (vals.length - 1)) * w, y + h - ((v - min) / span) * h]);
  const line = pts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt[0].toFixed(1)} ${pt[1].toFixed(1)}`).join(" ");
  const bottomY = (y + h + 3).toFixed(1);
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${bottomY} L${pts[0][0].toFixed(1)} ${bottomY} Z`;
  return { line, area };
}

/**
 * Render the Defiance Quiet Ledger Proposal 4 Strategy-first SVG share card.
 * - `16:9`: 1200x675 viewBox (2400x1350 @2x PNG) — Strategy flow on left, Equity curve on right
 * - `4:5`: 720x900 viewBox (1440x1800 @2x PNG) — Strategy flow on top, Equity curve on bottom
 */
export function renderBacktestCardSvg(
  result: DataframeBacktestResult,
  options: BacktestCardOptions = {},
): string {
  const format: BacktestCardFormat = options.format ?? "16:9";
  const theme: BacktestCardTheme = options.theme ?? "dark";
  const showBenchmark = options.showBenchmark ?? true;
  const statusLabel = options.statusLabel ?? "Custom replay";
  const p = getPalette(theme);

  const isPortrait = format === "4:5";
  const W = isPortrait ? 720 : 1200;
  const H = isPortrait ? 900 : 675;
  const padX = isPortrait ? 40 : 42;
  const canvas = isPortrait
    ? { x: 40, y: 196, w: 640, h: 254 }
    : { x: 42, y: 184, w: 548, h: 382 };
  const chart = isPortrait
    ? { x: 40, y: 486, w: 576, h: 258 }
    : { x: 626, y: 204, w: 468, h: 326 };
  const plotRight = chart.x + chart.w;

  const positive = result.stats.returnPct >= 0;
  const heroColor = positive ? p.positive : p.negative;
  const returnLabel = fmtSignedPct(result.stats.returnPct, 2);
  const returnPill = fmtSignedPct(result.stats.returnPct, 1);

  const sameYear = new Date(Date.parse(result.from)).getUTCFullYear() === new Date(Date.parse(result.through)).getUTCFullYear();
  const dateRange = `${fmtRangeDate(result.from, !sameYear)} to ${fmtRangeDate(result.through, !sameYear)}`;

  // Build Flow blocks inside `canvas`
  const hasModel = Boolean(result.flow.modelTitle);
  const flowBlocks: Array<{ role: "data" | "model" | "strategy" | "order"; header: string; title: string; subtitle: string; color: string }> = [
    { role: "data", header: "Data", title: result.flow.dataTitle, subtitle: result.flow.dataSubtitle, color: p.famData },
    ...(hasModel ? [{ role: "model" as const, header: "Model", title: result.flow.modelTitle!, subtitle: result.flow.modelSubtitle ?? "Custom model", color: p.famModel }] : []),
    { role: "strategy", header: "Strategy", title: result.flow.strategyTitle, subtitle: result.flow.strategySubtitle, color: p.famStrategy },
    { role: "order", header: "Order", title: result.flow.orderTitle, subtitle: result.flow.orderSubtitle, color: p.famOrder },
  ];

  const colCount = flowBlocks.length;
  const flowPadX = 18;
  const innerW = canvas.w - flowPadX * 2;
  const colGap = colCount >= 4 ? 14 : 24;
  const cardW = Math.min(184, Math.floor((innerW - colGap * (colCount - 1)) / colCount));
  const totalW = cardW * colCount + colGap * (colCount - 1);
  const startX = canvas.x + flowPadX + Math.round((innerW - totalW) / 2);

  const placedBlocks = flowBlocks.map((blk, idx) => {
    const h = blk.role === "data" ? (isPortrait ? 132 : 148) : (isPortrait ? 108 : 118);
    const x = startX + idx * (cardW + colGap);
    const y = canvas.y + Math.round((canvas.h - h) / 2);
    return { ...blk, x, y, w: cardW, h, midY: y + Math.round(h / 2) };
  });

  const wiresSvg = placedBlocks.slice(0, -1).map((from, i) => {
    const to = placedBlocks[i + 1];
    const x1 = from.x + from.w;
    const x2 = to.x;
    const dx = Math.max(12, (x2 - x1) * 0.5);
    return `<path d="M${x1.toFixed(1)} ${from.midY.toFixed(1)} C${(x1 + dx).toFixed(1)} ${from.midY.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${to.midY.toFixed(1)}, ${x2.toFixed(1)} ${to.midY.toFixed(1)}" fill="none" stroke="${to.color}" stroke-opacity="0.72" stroke-width="1.5" stroke-linecap="round"/>`;
  }).join("");

  const closes = result.bars.map(b => b.close);
  const blocksSvg = placedBlocks.map((b, idx) => {
    const headerH = 26;
    const maxT = Math.max(10, Math.floor((b.w - 22) / 7.0));
    const maxS = Math.max(12, Math.floor((b.w - 22) / 6.0));
    const folderTab = b.role === "data"
      ? `<path d="M${b.x} ${b.y + 8} Q${b.x} ${b.y - 7} ${b.x + 8} ${b.y - 7} H${b.x + Math.min(54, Math.round(b.w * 0.44))} Q${b.x + Math.min(62, Math.round(b.w * 0.5))} ${b.y - 7} ${b.x + Math.min(65, Math.round(b.w * 0.54))} ${b.y + 1} Z" fill="${p.nodeHeaderBg}" stroke="${b.color}" stroke-opacity="0.42" stroke-width="1"/>`
      : "";
    const outline = b.role === "order"
      ? `<path d="${sawtoothReceiptPath(b.x, b.y, b.w, b.h, 9)}" fill="${p.nodeBg}" stroke="${b.color}" stroke-opacity="0.32" stroke-width="1"/>`
      : b.role === "model"
        ? `<path d="${chamferedModelPath(b.x, b.y, b.w, b.h, 8)}" fill="${p.nodeBg}" stroke="${b.color}" stroke-opacity="0.52" stroke-width="1"/>`
        : `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="9" fill="${p.nodeBg}" stroke="${b.color}" stroke-opacity="${b.role === "data" ? "0.42" : "0.48"}" stroke-width="1"/>`;
    const spark = b.role === "data" && b.h >= 132
      ? sparkPaths(closes, b.x + 11, b.y + b.h - 40, b.w - 22, 26)
      : null;
    const sparkSvg = spark?.line
      ? `<path d="${spark.area}" fill="url(#dfSpk)"/><path d="${spark.line}" fill="none" stroke="${p.famData}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`
      : "";
    const inDot = idx > 0 ? `<circle cx="${b.x}" cy="${b.midY}" r="3" fill="${b.color}"/>` : "";
    const outDot = idx < placedBlocks.length - 1 ? `<circle cx="${b.x + b.w}" cy="${b.midY}" r="3" fill="${b.color}"/>` : "";
    return `
      ${folderTab}
      ${outline}
      <line x1="${b.x + 1}" y1="${b.y + headerH}" x2="${b.x + b.w - 1}" y2="${b.y + headerH}" stroke="${p.border}" stroke-width="1"/>
      <circle cx="${b.x + 15}" cy="${b.y + 13}" r="3.5" fill="${b.color}" fill-opacity="0.85"/>
      <text x="${b.x + 26}" y="${b.y + 16.5}" fill="${p.text2}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="11" font-weight="600">${esc(b.header)}</text>
      <text x="${b.x + 11}" y="${b.y + headerH + 26}" fill="${p.text}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="13" font-weight="700">${esc(clip(b.title, maxT))}</text>
      <text x="${b.x + 11}" y="${b.y + headerH + 46}" fill="${p.muted}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="11.5">${esc(clip(b.subtitle, maxS))}</text>
      ${sparkSvg}
      ${inDot}${outDot}`;
  }).join("");

  // Build Equity & Benchmark curves
  const stratPts = downsample(result.equityCurve, 120);
  const benchPts = showBenchmark ? downsample(result.benchmarkCurve, 120) : [];
  const s0 = result.stats.initialCash;
  const allVals = [...stratPts.map(pt => pt[1]), ...benchPts.map(pt => pt[1]), s0].filter(Number.isFinite);
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const pad = Math.max((rawMax - rawMin) * 0.1, s0 * 0.008);
  const minV = rawMin - pad;
  const maxV = rawMax + pad;
  const spanV = Math.max(1e-9, maxV - minV);

  const mapX = (i: number, len: number) => chart.x + (i / Math.max(1, len - 1)) * chart.w;
  const mapY = (v: number) => chart.y + chart.h - ((v - minV) / spanV) * chart.h;

  const sCoords = stratPts.map((pt, i) => [mapX(i, stratPts.length), mapY(pt[1])]);
  const sLine = sCoords.map((pt, i) => `${i === 0 ? "M" : "L"}${pt[0].toFixed(1)} ${pt[1].toFixed(1)}`).join(" ");
  const sArea = `${sLine} L${sCoords[sCoords.length - 1][0].toFixed(1)} ${(chart.y + chart.h).toFixed(1)} L${sCoords[0][0].toFixed(1)} ${(chart.y + chart.h).toFixed(1)} Z`;
  const endPt = sCoords[sCoords.length - 1];
  const endPillY = Math.max(chart.y + 12, Math.min(chart.y + chart.h - 12, endPt[1]));
  const baselineY = mapY(s0);

  const bLine = benchPts.length >= 2
    ? benchPts.map((pt, i) => `${i === 0 ? "M" : "L"}${mapX(i, benchPts.length).toFixed(1)} ${mapY(pt[1]).toFixed(1)}`).join(" ")
    : "";

  const maxAbsPct = Math.max(Math.abs(((maxV - s0) / s0) * 100), Math.abs(((minV - s0) / s0) * 100));
  const tickDigits = maxAbsPct >= 20 ? 0 : 1;
  const yTicksSvg = Array.from({ length: 5 }, (_, i) => {
    const frac = i / 4;
    const val = maxV - frac * (maxV - minV);
    const pct = ((val - s0) / s0) * 100;
    const y = chart.y + frac * chart.h;
    const lbl = Math.abs(pct) < 0.05 ? "0%" : `${pct > 0 ? "+" : "-"}${Math.abs(pct).toFixed(tickDigits)}%`;
    return `
      <line x1="${chart.x}" y1="${y.toFixed(1)}" x2="${plotRight}" y2="${y.toFixed(1)}" stroke="${p.border}" stroke-opacity="0.8" stroke-dasharray="2 4" stroke-width="1"/>
      <text x="${plotRight + 10}" y="${(y + 4).toFixed(1)}" fill="${p.muted}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="11">${lbl}</text>`;
  }).join("");

  const midIso = stratPts[Math.floor(stratPts.length / 2)][0];
  const dateTicks = [
    fmtRangeDate(result.from, !sameYear),
    fmtRangeDate(midIso, false),
    fmtRangeDate(result.through, !sameYear),
  ];

  // 4-column Quiet Ledger stats footer
  const stats = [
    { label: "Max drawdown", value: `${result.stats.maxDrawdownPct.toFixed(2)}%`, color: result.stats.maxDrawdownPct > 20 ? p.negative : p.text },
    { label: "Sharpe ratio", value: result.stats.sharpe !== null ? result.stats.sharpe.toFixed(2) : "-", color: result.stats.sharpe !== null && result.stats.sharpe > 0 ? p.positive : p.text },
    { label: "Win rate", value: result.stats.winRatePct !== null ? `${Math.round(result.stats.winRatePct)}%` : "-", color: p.text },
    { label: "Closed trades", value: String(result.stats.closedTrades), color: p.text },
  ];
  const footerRuleY = isPortrait ? 798 : 592;
  const footerColW = (W - padX * 2) / 4;
  const statsSvg = stats.map((st, idx) => {
    const x = padX + idx * footerColW;
    return `
      <text x="${x.toFixed(1)}" y="${footerRuleY + 26}" fill="${p.muted}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="11.5">${esc(st.label)}</text>
      <text x="${x.toFixed(1)}" y="${footerRuleY + 54}" fill="${st.color}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="20" font-weight="600">${esc(st.value)}</text>`;
  }).join("");

  const statusGroupX = W - padX - dateRange.length * 5.8 - 18;
  const benchLegend = bLine
    ? `<g transform="translate(154,0)"><line x1="0" y1="0" x2="12" y2="0" stroke="${p.muted}" stroke-width="1.5" stroke-dasharray="3 3"/><text x="18" y="4" fill="${p.muted}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="11.5">B&amp;H ${esc(fmtSignedPct(result.stats.buyHoldPct, 2))}</text></g>`
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2}" height="${H * 2}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(result.name)} ${esc(returnLabel)}">
  <title>${esc(result.name)} Defiance</title>
  <defs>
    <pattern id="dfDots" width="17" height="17" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="0.95" fill="${p.dot}"/></pattern>
    <linearGradient id="dfEq" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${heroColor}" stop-opacity="${theme === "paper" ? "0.18" : "0.24"}"/>
      <stop offset="82%" stop-color="${heroColor}" stop-opacity="0.02"/>
      <stop offset="100%" stop-color="${heroColor}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="dfSpk" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${p.famData}" stop-opacity="${theme === "paper" ? "0.22" : "0.3"}"/>
      <stop offset="100%" stop-color="${p.famData}" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="dfVig" cx="50%" cy="50%" r="68%">
      <stop offset="52%" stop-color="${p.canvasBg}" stop-opacity="0"/>
      <stop offset="100%" stop-color="${p.bg}" stop-opacity="${theme === "paper" ? "0.32" : "0.72"}"/>
    </radialGradient>
    <clipPath id="dfClip"><rect x="${canvas.x}" y="${canvas.y}" width="${canvas.w}" height="${canvas.h}" rx="12"/></clipPath>
  </defs>
  <rect width="${W}" height="${H}" rx="16" fill="${p.bg}"/>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="15.5" fill="none" stroke="${p.border}" stroke-width="1"/>
  <g transform="translate(${padX},28)">
    <rect width="26" height="26" rx="6" fill="${p.brand}"/>
    <svg x="0" y="0" width="26" height="26" viewBox="0 0 64 64"><path d="M16.5 14.5H34A17.5 17.5 0 0 1 34 49.5H16.5V42H34A10 10 0 0 0 34 22H16.5Z" fill="${p.onBrand}"/><rect x="16.5" y="25.5" width="8.5" height="13" fill="${p.onBrand}"/></svg>
    <text x="36" y="17.5" fill="${p.text2}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="13.5" font-weight="600">defiance.so</text>
  </g>
  <text x="${W - padX}" y="45" text-anchor="end" fill="${p.muted}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="12.5">${esc(dateRange)}</text>
  <g transform="translate(${statusGroupX.toFixed(1)},41)">
    <text x="0" y="4" text-anchor="end" fill="${p.text2}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="12.5" font-weight="600">${esc(statusLabel)}</text>
    <circle cx="${(-(statusLabel.length * 5.6 + 9)).toFixed(1)}" cy="0" r="3.2" fill="${p.muted}"/>
  </g>
  <text x="${padX}" y="112" fill="${p.text}" font-family="Newsreader, Iowan Old Style, Georgia, serif" font-size="${isPortrait ? "35" : "38"}" font-weight="400" letter-spacing="-0.7">${esc(clip(result.name, isPortrait ? 26 : 36))}</text>
  <text x="${padX}" y="144" fill="${p.text2}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="14">${esc(clip(result.description, isPortrait ? 58 : 78))}</text>
  <text x="${W - padX}" y="116" text-anchor="end" fill="${heroColor}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="${isPortrait ? "46" : "50"}" font-weight="700" letter-spacing="-1.4">${esc(returnLabel)}</text>
  <text x="${W - padX}" y="144" text-anchor="end" fill="${p.text}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="15.5" font-weight="600">${esc(fmtUsdShort(result.stats.endEquity))}<tspan fill="${p.muted}" font-size="12.5" font-weight="400">  ${esc(fmtStartShort(s0))}</tspan></text>
  <rect x="${canvas.x}" y="${canvas.y}" width="${canvas.w}" height="${canvas.h}" rx="12" fill="${p.canvasBg}" stroke="${p.border}" stroke-width="1"/>
  <g clip-path="url(#dfClip)">
    <rect x="${canvas.x}" y="${canvas.y}" width="${canvas.w}" height="${canvas.h}" fill="url(#dfDots)"/>
    <rect x="${canvas.x}" y="${canvas.y}" width="${canvas.w}" height="${canvas.h}" fill="url(#dfVig)"/>
    ${wiresSvg}
    ${blocksSvg}
  </g>
  ${isPortrait ? `<line x1="${padX}" y1="468" x2="${W - padX}" y2="468" stroke="${p.border}" stroke-width="1"/>` : `<line x1="608" y1="184" x2="608" y2="566" stroke="${p.border}" stroke-width="1"/>`}
  <g transform="translate(${chart.x},${chart.y - 16})">
    <line x1="0" y1="0" x2="12" y2="0" stroke="${heroColor}" stroke-width="2" stroke-linecap="round"/>
    <text x="18" y="4" fill="${p.text2}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="12" font-weight="600">Backtest<tspan fill="${heroColor}">  ${esc(returnLabel)}</tspan></text>
    ${benchLegend}
  </g>
  ${yTicksSvg}
  <line x1="${chart.x}" y1="${baselineY.toFixed(1)}" x2="${plotRight}" y2="${baselineY.toFixed(1)}" stroke="${p.borderStrong}" stroke-opacity="0.65" stroke-dasharray="4 4" stroke-width="1"/>
  <path d="${sArea}" fill="url(#dfEq)"/>
  ${bLine ? `<path d="${bLine}" fill="none" stroke="${p.muted}" stroke-opacity="0.65" stroke-width="1.4" stroke-dasharray="4 4" stroke-linejoin="round"/>` : ""}
  <line x1="${chart.x}" y1="${endPt[1].toFixed(1)}" x2="${plotRight}" y2="${endPt[1].toFixed(1)}" stroke="${heroColor}" stroke-opacity="0.42" stroke-dasharray="3 4" stroke-width="1"/>
  <path d="${sLine}" fill="none" stroke="${heroColor}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
  <circle cx="${endPt[0].toFixed(1)}" cy="${endPt[1].toFixed(1)}" r="8" fill="${heroColor}" fill-opacity="0.18"/>
  <circle cx="${endPt[0].toFixed(1)}" cy="${endPt[1].toFixed(1)}" r="3.8" fill="${heroColor}"/>
  <rect x="${plotRight + 6}" y="${(endPillY - 11).toFixed(1)}" width="54" height="22" rx="5" fill="${heroColor}"/>
  <text x="${plotRight + 33}" y="${(endPillY + 4).toFixed(1)}" text-anchor="middle" fill="${p.pillInk}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="11" font-weight="700">${esc(returnPill)}</text>
  <text x="${chart.x}" y="${chart.y + chart.h + 24}" fill="${p.muted}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="11">${esc(dateTicks[0])}</text>
  <text x="${(chart.x + chart.w / 2).toFixed(1)}" y="${chart.y + chart.h + 24}" text-anchor="middle" fill="${p.muted}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="11">${esc(dateTicks[1])}</text>
  <text x="${plotRight}" y="${chart.y + chart.h + 24}" text-anchor="end" fill="${p.muted}" font-family="DIN 2014, -apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="11">${esc(dateTicks[2])}</text>
  <line x1="${padX}" y1="${footerRuleY}" x2="${W - padX}" y2="${footerRuleY}" stroke="${p.border}" stroke-width="1"/>
  ${statsSvg}
</svg>`;
}

/** Browser utility: rasterize an exported Defiance card SVG string into a 2x retina PNG Blob. */
export async function svgToPngBlob(svgMarkup: string): Promise<Blob> {
  if (typeof document === "undefined" || typeof Image === "undefined") {
    throw new Error("svgToPngBlob requires a browser DOM canvas. In Node.js, write toSvg() or open toHtml() to download PNG.");
  }
  const wMatch = /\bwidth="(\d+)"/.exec(svgMarkup);
  const hMatch = /\bheight="(\d+)"/.exec(svgMarkup);
  const width = wMatch ? Number(wMatch[1]) : 2400;
  const height = hMatch ? Number(hMatch[1]) : 1350;
  const svgBlob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Could not render backtest card SVG."));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable.");
    ctx.drawImage(img, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("PNG encoding failed."))), "image/png");
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Render a standalone, self-contained interactive Defiance Quiet Ledger HTML report.
 * Includes the 16:9 & 4:5 equity-curve share card switcher with 1-click SVG/PNG download,
 * interactive candlestick + trade-marker price chart, walk-forward folds, and full trade tape.
 */
export function renderBacktestReportHtml(
  result: DataframeBacktestResult,
  options: BacktestHtmlOptions = {},
): string {
  const theme: BacktestCardTheme = options.theme ?? "dark";
  const p = getPalette(theme);
  const title = options.title ?? result.name;
  const card16x9 = renderBacktestCardSvg(result, { format: "16:9", theme });
  const card4x5 = renderBacktestCardSvg(result, { format: "4:5", theme });

  const safeJson = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");
  // Milliseconds distinguish fills on separate sub-minute candles.
  const stamp = (iso: string) => iso.replace("T", " ").replace(/(\.000)?Z$/, "");
  const compactBars = result.bars.slice(-240).map(b => [stamp(b.iso), b.open, b.high, b.low, b.close]);
  const compactTrades = result.trades.map(t => ({
    id: t.id,
    side: t.side,
    isPartial: t.isPartial,
    closedPct: t.closedPct,
    leverage: t.leverage,
    entryIso: stamp(t.entryIso),
    exitIso: stamp(t.exitIso),
    entryPrice: t.entryPrice,
    exitPrice: t.exitPrice,
    pnlUsd: Number(t.pnlUsd.toFixed(2)),
    returnPct: Number(t.returnPct.toFixed(2)),
    fundingUsd: Number(t.fundingUsd.toFixed(2)),
    holdBars: t.holdBars,
    exitReason: t.exitReason,
    triggerReason: t.triggerReason,
  }));

  const foldsRows = result.walkForwardFolds.length > 0
    ? `<section class="panel">
        <div class="panel-head"><h2>Walk-forward folds</h2><span class="meta">${result.walkForwardFolds.length} equal splits</span></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Fold</th><th>Window</th><th class="num">Return</th><th class="num">Buy &amp; Hold</th><th class="num">Max drawdown</th><th class="num">Sharpe</th><th class="num">Trades</th><th class="num">Win rate</th></tr></thead>
          <tbody>${result.walkForwardFolds.map(f => `
            <tr>
              <td>Fold ${f.fold}</td>
              <td class="muted">${esc(f.from.slice(0, 10))} to ${esc(f.through.slice(0, 10))}</td>
              <td class="num ${f.returnPct >= 0 ? "pos" : "neg"}">${esc(fmtSignedPct(f.returnPct))}</td>
              <td class="num muted">${esc(fmtSignedPct(f.buyHoldPct))}</td>
              <td class="num">${f.maxDrawdownPct.toFixed(2)}%</td>
              <td class="num">${f.sharpe !== null ? f.sharpe.toFixed(2) : "-"}</td>
              <td class="num">${f.trades}</td>
              <td class="num">${f.winRatePct !== null ? `${Math.round(f.winRatePct)}%` : "-"}</td>
            </tr>`).join("")}
          </tbody>
        </table></div>
      </section>`
    : "";

  const positionRate = result.stats.partialExits && result.stats.positionWinRatePct != null
    ? '<div class="kpi"><span class="kpi-k">Position win rate</span><span class="kpi-v">' + Math.round(result.stats.positionWinRatePct) + '%</span></div>'
    : "";
  const tradeCount = (compactTrades.length > 200 ? "Latest 200 of " : "") + compactTrades.length;
  const tradesRows = compactTrades.length > 0
    ? compactTrades.slice(-200).reverse().map(t => `
        <tr>
          <td class="muted">#${t.id}</td>
          <td><span class="side-tag ${t.side}">${t.side === "long" ? "Long" : "Short"}${t.leverage > 1.05 ? ` ${t.leverage}x` : ""}</span>${t.closedPct < 99.999999 ? ` <span class="muted">${Number(t.closedPct.toFixed(2))}%</span>` : ""}</td>
          <td class="muted">${esc(t.entryIso)}</td>
          <td class="muted">${esc(t.exitIso)}</td>
          <td class="num">${t.entryPrice.toLocaleString("en-US", {maximumSignificantDigits: 10})}</td>
          <td class="num">${t.exitPrice.toLocaleString("en-US", {maximumSignificantDigits: 10})}</td>
          <td class="num ${t.returnPct >= 0 ? "pos" : "neg"}">${esc(fmtSignedPct(t.returnPct))}</td>
          <td class="num ${t.pnlUsd >= 0 ? "pos" : "neg"}">${t.pnlUsd >= 0 ? "+" : "-"}$${Math.abs(t.pnlUsd).toFixed(2)}</td>
          <td class="num muted">${t.holdBars}</td>
          <td class="muted">${esc(t.triggerReason)}</td>
          <td class="muted">${esc(t.exitReason.replace(/_/g, " "))}</td>
        </tr>`).join("")
    : `<tr><td colspan="11" class="muted" style="text-align:center;padding:24px;">No closed trades on this window</td></tr>`;

  const s = result.stats;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(title)} Defiance Backtest</title>
<style>
  :root {
    --bg: ${p.bg};
    --surface: ${p.nodeBg};
    --inset: ${p.canvasBg};
    --border: ${p.border};
    --text: ${p.text};
    --text2: ${p.text2};
    --muted: ${p.muted};
    --pos: ${p.positive};
    --neg: ${p.negative};
    --brand: ${p.brand};
    --serif: 'Newsreader', 'Iowan Old Style', Georgia, serif;
    --sans: 'DIN 2014', -apple-system, BlinkMacSystemFont, 'SF Pro Display', Arial, sans-serif;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: var(--bg); color: var(--text); font-family: var(--sans); padding: 28px 24px 64px; -webkit-font-smoothing: antialiased; }
  .shell { max-width: 1180px; margin: 0 auto; display: flex; flex-direction: column; gap: 22px; }
  .topbar { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; border-bottom: 1px solid var(--border); padding-bottom: 18px; }
  .brand { display: inline-flex; align-items: center; gap: 10px; font-size: 13px; color: var(--text2); font-weight: 600; }
  .brand-d { width: 24px; height: 24px; border-radius: 6px; background: var(--brand); color: #fff; display: inline-flex; align-items: center; justify-content: center; font-weight: 800; font-size: 13px; }
  .hero { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; flex-wrap: wrap; }
  .hero h1 { font-family: var(--serif); font-size: 38px; font-weight: 400; letter-spacing: -0.025em; line-height: 1.08; }
  .hero p { color: var(--text2); font-size: 14px; margin-top: 8px; max-width: 680px; line-height: 1.5; }
  .hero-right { text-align: right; font-variant-numeric: tabular-nums; }
  .hero-ret { font-size: 46px; font-weight: 700; letter-spacing: -0.03em; line-height: 1; }
  .hero-eq { margin-top: 6px; font-size: 15px; color: var(--text2); }
  .pos { color: var(--pos); }
  .neg { color: var(--neg); }
  .muted { color: var(--muted); }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .kpi-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 16px; border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); padding: 18px 0; }
  .kpi { display: flex; flex-direction: column; gap: 4px; }
  .kpi-k { font-size: 11.5px; color: var(--muted); }
  .kpi-v { font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .panel { border: 1px solid var(--border); border-radius: 14px; background: var(--inset); overflow: hidden; }
  .panel-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 18px; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
  .panel-head h2 { font-size: 14px; font-weight: 600; }
  .meta { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .seg { display: inline-flex; border: 1px solid var(--border); border-radius: 8px; padding: 2px; background: var(--surface); gap: 2px; }
  .seg button, .btn { border: 1px solid transparent; background: transparent; color: var(--text2); font-family: var(--sans); font-size: 12px; font-weight: 500; padding: 5px 11px; border-radius: 6px; cursor: pointer; }
  .seg button.active { background: var(--bg); color: var(--text); border-color: var(--border); }
  .btn { border-color: var(--border); background: var(--surface); color: var(--text); }
  .btn-primary { background: var(--brand); color: #fff; border-color: var(--brand); }
  .card-stage { padding: 18px; display: flex; justify-content: center; background: var(--bg); }
  .card-stage svg { width: 100%; max-width: 1080px; height: auto; display: block; border-radius: 12px; }
  .card-stage.is-portrait svg { max-width: 520px; }
  .charts-grid { display: grid; grid-template-columns: 1fr; gap: 18px; }
  .canvas-box { position: relative; padding: 14px 18px 18px; }
  .canvas-box canvas { width: 100%; height: 290px; display: block; }
  .tooltip { position: absolute; top: 18px; left: 24px; font-size: 12px; color: var(--text2); font-variant-numeric: tabular-nums; pointer-events: none; }
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th { text-align: left; font-weight: 500; color: var(--muted); padding: 10px 14px; border-bottom: 1px solid var(--border); white-space: nowrap; }
  td { padding: 10px 14px; border-bottom: 1px solid var(--border); white-space: nowrap; }
  tr:last-child td { border-bottom: 0; }
  .side-tag { display: inline-block; padding: 2px 7px; border-radius: 4px; font-size: 11px; font-weight: 600; }
  .side-tag.long { color: var(--pos); background: rgba(73,216,191,0.12); }
  .side-tag.short { color: var(--neg); background: rgba(255,160,156,0.12); }
</style>
</head>
<body>
<div class="shell">
  <div class="topbar">
    <div class="brand"><span class="brand-d">D</span><span>defiance.so</span></div>
    <span class="meta">${esc(result.pair)} ${esc(result.interval)} ${esc(result.from.slice(0, 10))} to ${esc(result.through.slice(0, 10))}</span>
  </div>

  <div class="hero">
    <div>
      <h1>${esc(title)}</h1>
      <p>${esc(result.description)}</p>
    </div>
    <div class="hero-right">
      <div class="hero-ret ${s.returnPct >= 0 ? "pos" : "neg"}">${esc(fmtSignedPct(s.returnPct))}</div>
      <div class="hero-eq">${esc(fmtUsdShort(s.endEquity))} (${esc(fmtStartShort(s.initialCash))})</div>
    </div>
  </div>

  <div class="kpi-strip">
    <div class="kpi"><span class="kpi-k">Buy &amp; Hold</span><span class="kpi-v ${s.buyHoldPct >= 0 ? "pos" : "neg"}">${esc(fmtSignedPct(s.buyHoldPct))}</span></div>
    <div class="kpi"><span class="kpi-k">Max drawdown</span><span class="kpi-v">${s.maxDrawdownPct.toFixed(2)}%</span></div>
    <div class="kpi"><span class="kpi-k">Sharpe ratio</span><span class="kpi-v">${s.sharpe !== null ? s.sharpe.toFixed(2) : "-"}</span></div>
    <div class="kpi"><span class="kpi-k">Profit factor</span><span class="kpi-v">${s.profitFactor !== null ? s.profitFactor.toFixed(2) : "-"}</span></div>
    <div class="kpi"><span class="kpi-k">Win rate</span><span class="kpi-v">${s.winRate !== null ? `${Math.round(s.winRate)}%` : "-"}</span></div>
    ${positionRate}
    <div class="kpi"><span class="kpi-k">Closed trades</span><span class="kpi-v">${s.closedTrades}</span></div>
    <div class="kpi"><span class="kpi-k">Fees paid</span><span class="kpi-v">$${s.totalFeesUsd.toFixed(2)}</span></div>
    ${Math.abs(s.totalFundingUsd) >= 0.01 ? `<div class="kpi"><span class="kpi-k">Net funding</span><span class="kpi-v ${s.totalFundingUsd > 0 ? "neg" : "pos"}">${s.totalFundingUsd > 0 ? "-" : "+"}$${Math.abs(s.totalFundingUsd).toFixed(2)}</span></div>` : ""}
    ${s.avgLeverage !== null && s.avgLeverage > 1.05 ? `<div class="kpi"><span class="kpi-k">Avg leverage</span><span class="kpi-v">${s.avgLeverage.toFixed(1)}x</span></div>` : ""}
  </div>

  <section class="panel">
    <div class="panel-head">
      <h2>Shareable strategy card</h2>
      <div class="controls">
        <div class="seg" id="fmtSeg">
          <button type="button" class="active" data-fmt="16:9">16:9 X</button>
          <button type="button" data-fmt="4:5">4:5 Mobile</button>
        </div>
        <button type="button" class="btn" id="dlSvg">Download SVG</button>
        <button type="button" class="btn btn-primary" id="dlPng">Download 2x PNG</button>
      </div>
    </div>
    <div class="card-stage" id="cardStage">${card16x9}</div>
  </section>

  <div class="charts-grid">
    <section class="panel">
      <div class="panel-head"><h2>Price &amp; trade markers</h2><span class="meta">${esc(result.pair)} (${compactBars.length} bars shown)</span></div>
      <div class="canvas-box">
        <div class="tooltip" id="priceTip">Hover chart to inspect bars</div>
        <canvas id="priceCanvas"></canvas>
      </div>
    </section>
  </div>

  ${foldsRows}

  <section class="panel">
    <div class="panel-head"><h2>Trade tape</h2><span class="meta">${tradeCount} closed trades</span></div>
    <div class="table-wrap"><table>
      <thead><tr><th>#</th><th>Side</th><th>Entry</th><th>Exit</th><th class="num">Entry px</th><th class="num">Exit px</th><th class="num">Return</th><th class="num">PnL</th><th class="num">Bars</th><th>Trigger</th><th>Exit</th></tr></thead>
      <tbody>${tradesRows}</tbody>
    </table></div>
  </section>
</div>
<script>
const CARD_16X9 = ${safeJson(card16x9)};
const CARD_4X5 = ${safeJson(card4x5)};
const BARS = ${safeJson(compactBars)};
const TRADES = ${safeJson(compactTrades)};
const POS_COLOR = ${safeJson(p.positive)};
const NEG_COLOR = ${safeJson(p.negative)};
const BORDER_COLOR = ${safeJson(p.border)};
const MUTED_COLOR = ${safeJson(p.muted)};

let currentFmt = '16:9';
const stage = document.getElementById('cardStage');
document.getElementById('fmtSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-fmt]');
  if (!b) return;
  currentFmt = b.dataset.fmt;
  document.querySelectorAll('#fmtSeg button').forEach(x => x.classList.toggle('active', x === b));
  stage.classList.toggle('is-portrait', currentFmt === '4:5');
  stage.innerHTML = currentFmt === '4:5' ? CARD_4X5 : CARD_16X9;
});

function currentSvg() { return currentFmt === '4:5' ? CARD_4X5 : CARD_16X9; }
document.getElementById('dlSvg').addEventListener('click', () => {
  const blob = new Blob([currentSvg()], { type: 'image/svg+xml;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'defiance-backtest-' + currentFmt.replace(':', 'x') + '.svg';
  a.click();
});
document.getElementById('dlPng').addEventListener('click', () => {
  const svg = currentSvg();
  const w = currentFmt === '4:5' ? 1440 : 2400;
  const h = currentFmt === '4:5' ? 1800 : 1350;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    c.toBlob(blob => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'defiance-backtest-' + currentFmt.replace(':', 'x') + '.png';
      a.click();
    }, 'image/png');
    URL.revokeObjectURL(url);
  };
  img.src = url;
});

function drawPriceChart(hoverIdx) {
  const canvas = document.getElementById('priceCanvas');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(300, Math.round(rect.width * dpr));
  canvas.height = Math.round(290 * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const W = rect.width, H = 290, padL = 8, padR = 64, padT = 26, padB = 24;
  const pw = W - padL - padR, ph = H - padT - padB;
  ctx.clearRect(0, 0, W, H);
  if (!BARS.length) return;
  let lo = Infinity, hi = -Infinity;
  for (const b of BARS) { lo = Math.min(lo, b[3]); hi = Math.max(hi, b[2]); }
  const span = Math.max(1e-9, hi - lo);
  lo -= span * 0.06; hi += span * 0.06;
  const yOf = v => padT + ((hi - v) / (hi - lo)) * ph;
  const step = pw / Math.max(1, BARS.length);
  const cw = Math.max(1.5, Math.min(8, step * 0.65));

  ctx.strokeStyle = BORDER_COLOR; ctx.lineWidth = 1; ctx.fillStyle = MUTED_COLOR; ctx.font = '11px DIN 2014, Arial, sans-serif';
  for (let i = 0; i <= 4; i++) {
    const y = padT + (i / 4) * ph;
    const val = hi - (i / 4) * (hi - lo);
    ctx.beginPath(); ctx.setLineDash([2, 4]); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillText(Math.abs(val) < 0.01 ? val.toExponential(2) : Number(val.toPrecision(6)).toString(), W - padR + 8, y + 4);
  }
  BARS.forEach((b, i) => {
    const x = padL + i * step + step * 0.5;
    const up = b[4] >= b[1];
    ctx.strokeStyle = up ? POS_COLOR : NEG_COLOR;
    ctx.fillStyle = up ? POS_COLOR : NEG_COLOR;
    ctx.beginPath(); ctx.moveTo(x, yOf(b[2])); ctx.lineTo(x, yOf(b[3])); ctx.stroke();
    const top = Math.min(yOf(b[1]), yOf(b[4]));
    const bh = Math.max(1.5, Math.abs(yOf(b[4]) - yOf(b[1])));
    ctx.fillRect(x - cw / 2, top, cw, bh);
  });
  const idxByIso = new Map(BARS.map((b, i) => [b[0], i]));
  for (const t of TRADES) {
    const xi = idxByIso.get(t.exitIso);
    if (xi !== undefined) {
      ctx.fillStyle = t.pnlUsd >= 0 ? POS_COLOR : NEG_COLOR;
      ctx.beginPath();
      ctx.arc(padL + (xi + 0.5) * step, yOf(t.exitPrice), 3, 0, 2 * Math.PI);
      ctx.fill();
    }
    const ei = idxByIso.get(t.entryIso);
    if (ei !== undefined) {
      const x = padL + ei * step + step * 0.5;
      const y = yOf(t.entryPrice);
      ctx.fillStyle = t.side === 'long' ? POS_COLOR : NEG_COLOR;
      ctx.beginPath();
      if (t.side === 'long') { ctx.moveTo(x, y + 4); ctx.lineTo(x - 5, y + 12); ctx.lineTo(x + 5, y + 12); }
      else { ctx.moveTo(x, y - 4); ctx.lineTo(x - 5, y - 12); ctx.lineTo(x + 5, y - 12); }
      ctx.closePath(); ctx.fill();
    }
  }
  if (typeof hoverIdx === 'number' && BARS[hoverIdx]) {
    const b = BARS[hoverIdx];
    const x = padL + hoverIdx * step + step * 0.5;
    ctx.strokeStyle = MUTED_COLOR; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, H - padB); ctx.stroke(); ctx.setLineDash([]);
    document.getElementById('priceTip').textContent = b[0] + '   O ' + Number(b[1].toPrecision(9)) + '   H ' + Number(b[2].toPrecision(9)) + '   L ' + Number(b[3].toPrecision(9)) + '   C ' + Number(b[4].toPrecision(9));
  }
}
const pc = document.getElementById('priceCanvas');
pc.addEventListener('mousemove', (e) => {
  const rect = pc.getBoundingClientRect();
  const rel = (e.clientX - rect.left - 8) / Math.max(1, rect.width - 72);
  const idx = Math.max(0, Math.min(BARS.length - 1, Math.floor(rel * BARS.length)));
  drawPriceChart(idx);
});
window.addEventListener('resize', () => drawPriceChart());
drawPriceChart();
</script>
</body>
</html>`;
}
