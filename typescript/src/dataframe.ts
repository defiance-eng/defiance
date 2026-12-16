/**
 * Local causal dataframe backtester for arbitrary pairs, custom OHLCV bars, and user-supplied signals.
 * Zero external dependencies — works identically in Node.js 20+ and browsers.
 */

import {
  renderBacktestCardSvg,
  renderBacktestReportHtml,
  svgToPngBlob,
  type BacktestCardOptions,
  type BacktestHtmlOptions,
} from "./dataframe-visuals.js";

/** A single OHLCV + custom-feature bar in a normalized dataframe. */
export interface DataframeBar {
  /** Unix timestamp in milliseconds (UTC). */
  ts: number;
  /** ISO-8601 UTC timestamp string. */
  iso: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  /** Any extra custom numeric/string/boolean feature columns attached to the bar. */
  features: Record<string, number | string | boolean | null>;
}

/** Row-oriented input record (flexible timestamp key: `ts`, `timestamp`, `time`, or `date`). */
export type DataframeRowInput = Record<string, unknown>;

/** Columnar dataframe input (e.g. `{ ts: [...], close: [...], mySignal: [...] }`). */
export type ColumnarDataframeInput = Record<string, ReadonlyArray<unknown>>;

/** Any supported dataframe representation: row records, columnar table, or CSV string. */
export type DataframeInput =
  | ReadonlyArray<DataframeRowInput>
  | ColumnarDataframeInput
  | string;

export type TradeSide = "long" | "short";

export type SignalOrder = {
  side: TradeSide | "close";
  /** Fraction of current equity to allocate (`1..100`, default uses backtest `sizePct`). */
  sizePct?: number;
  /** Position leverage multiplier (`> 0`, default uses backtest `leverage`). */
  leverage?: number;
  /** Take-profit threshold in percent of entry price (e.g. `6` for `+6%`). */
  takeProfitPct?: number;
  /** Stop-loss threshold in percent of entry price (e.g. `3` for `-3%`). */
  stopLossPct?: number;
  /** Maximum number of bars to hold before automatic close. */
  holdBars?: number;
  /** Human-readable trigger explanation recorded on the trade tape. */
  reason?: string;
};

export type SignalAction =
  | "buy"
  | "long"
  | "sell"
  | "short"
  | "close"
  | "flat"
  | SignalOrder
  | null
  | undefined;

export interface OpenPositionState {
  side: TradeSide;
  entryTs: number;
  entryIso: string;
  entryIndex: number;
  entryPrice: number;
  sizeUsd: number;
  notionalUsd: number;
  leverage: number;
  takeProfitPct?: number;
  stopLossPct?: number;
  holdBars?: number;
  reason?: string;
}

/** Strictly causal context passed to callback strategies on bar `index`. */
export interface StrategyContext {
  /** Zero-based index of the current bar. */
  readonly index: number;
  /** Read-only slice of bars from `0` through `index` (no future bars exposed). */
  readonly history: ReadonlyArray<DataframeBar>;
  /** Currently open position, or `null` when flat. */
  readonly position: Readonly<OpenPositionState> | null;
  /** Current mark-to-market equity in USD. */
  readonly equity: number;
  /** Unallocated cash balance in USD. */
  readonly cash: number;
  /** Bars elapsed since entering the current position (`0` when flat). */
  readonly barsInPosition: number;
  /** Unrealized return in percent on the current position (`0` when flat). */
  readonly unrealizedPct: number;
}

export type DataframeStrategyFn = (bar: DataframeBar, ctx: StrategyContext) => SignalAction;

export type RuleOperator = ">" | ">=" | "<" | "<=" | "cross_above" | "cross_below";

export interface DataframeRuleSpec {
  /** Column name to evaluate (`"close"`, `"volume"`, or any custom feature column). */
  column: string;
  operator: RuleOperator;
  threshold: number;
  /** Direction to enter when the rule fires (default `"long"`). */
  side?: TradeSide;
  /** Optional exit column + condition. */
  exitColumn?: string;
  exitOperator?: RuleOperator;
  exitThreshold?: number;
  sizePct?: number;
  leverage?: number;
  takeProfitPct?: number;
  stopLossPct?: number;
  holdBars?: number;
  reason?: string;
}

export interface FlowBlockSummary {
  dataTitle?: string;
  dataSubtitle?: string;
  modelTitle?: string;
  modelSubtitle?: string;
  strategyTitle?: string;
  strategySubtitle?: string;
  orderTitle?: string;
  orderSubtitle?: string;
}

export interface DataframeBacktestOptions {
  /** Trading pair or asset label (e.g. `"BTC-PERP"`, `"NVDA"`, `"SOL/USDC"`). */
  pair: string;
  /** Human-readable strategy title shown on charts and exported cards. */
  name?: string;
  /** Plain-English 1-sentence strategy description shown on charts and cards. */
  description?: string;
  /** Starting portfolio cash in USD (default `10_000`). */
  initialCash?: number;
  /** Default position allocation percent of equity (`1..100`, default `100`). */
  sizePct?: number;
  /** Default leverage multiplier (`> 0`, default `1`). */
  leverage?: number;
  /** Fee per fill side in basis points (default `5` bps per fill). */
  feeBps?: number;
  /** Slippage per fill side in basis points (default `0`). */
  slippageBps?: number;
  /** Default take-profit percent (optional). */
  takeProfitPct?: number;
  /** Default stop-loss percent (optional). */
  stopLossPct?: number;
  /** Default max hold bars (optional). */
  holdBars?: number;
  /**
   * Execution fill timing:
   * - `"next_open"` (default, strictly causal): signals on bar `i` close fill at bar `i + 1` open.
   * - `"close"`: signals on bar `i` fill at bar `i` close.
   */
  fillOn?: "next_open" | "close";
  /** Allow flipping directly from long to short (or short to long) on an opposite signal (default `true`). */
  allowFlip?: boolean;
  /** Strategy callback evaluated once per bar. Mutually exclusive with `signalColumn` and `rule`. */
  strategy?: DataframeStrategyFn;
  /** Name of a precomputed signal column (`>0`/`"buy"`/`"long"`, `<0`/`"sell"`/`"short"`, `0`/`"close"`). */
  signalColumn?: string;
  /** Declarative single-column threshold or crossover rule. */
  rule?: DataframeRuleSpec;
  /** Number of equal-length walk-forward folds to summarize (default `4` when `>= 40` bars, `0` to disable). */
  walkForwardFolds?: number;
  /** Optional custom labels for the Defiance Studio Flow diagram rendered on cards and reports. */
  flow?: FlowBlockSummary;
  /** Optional bar interval override (e.g. `"1h"`, `"1d"`). Auto-detected from timestamps when omitted. */
  interval?: string;
}

export interface DataframeTrade {
  id: number;
  side: TradeSide;
  entryTs: number;
  entryIso: string;
  exitTs: number;
  exitIso: string;
  entryPrice: number;
  exitPrice: number;
  sizeUsd: number;
  notionalUsd: number;
  leverage: number;
  pnlUsd: number;
  returnPct: number;
  feesUsd: number;
  holdBars: number;
  exitReason: "signal" | "take_profit" | "stop_loss" | "hold_limit" | "flip" | "end_of_data";
  triggerReason: string;
}

export interface WalkForwardFold {
  fold: number;
  from: string;
  through: string;
  bars: number;
  returnPct: number;
  buyHoldPct: number;
  maxDrawdownPct: number;
  sharpe: number | null;
  trades: number;
  winRatePct: number | null;
}

export interface DataframeBacktestStats {
  initialCash: number;
  endEquity: number;
  pnlUsd: number;
  returnPct: number;
  buyHoldEquity: number;
  buyHoldPct: number;
  alphaPct: number;
  maxDrawdownPct: number;
  sharpe: number | null;
  sortino: number | null;
  calmar: number | null;
  profitFactor: number | null;
  closedTrades: number;
  wins: number;
  losses: number;
  winRatePct: number | null;
  avgWinPct: number | null;
  avgLossPct: number | null;
  avgHoldBars: number | null;
  totalFeesUsd: number;
}

export interface DataframeBacktestResult {
  pair: string;
  name: string;
  description: string;
  interval: string;
  from: string;
  through: string;
  barsCount: number;
  feeBps: number;
  slippageBps: number;
  fillOn: "next_open" | "close";
  stats: DataframeBacktestStats;
  equityCurve: [string, number][];
  benchmarkCurve: [string, number][];
  drawdownCurve: [string, number][];
  bars: DataframeBar[];
  trades: DataframeTrade[];
  walkForwardFolds: WalkForwardFold[];
  flow: Required<Pick<FlowBlockSummary, "dataTitle" | "dataSubtitle" | "strategyTitle" | "strategySubtitle" | "orderTitle" | "orderSubtitle">> & {
    modelTitle?: string;
    modelSubtitle?: string;
  };
  /** Render a Defiance Quiet Ledger Strategy-first SVG share card (`16:9` or `4:5`, `dark` or `paper`). */
  toSvg: (options?: BacktestCardOptions) => string;
  /** Render a standalone interactive Defiance Quiet Ledger HTML report with embedded equity-curve share cards, an interactive candlestick price chart, walk-forward folds, and trade tape. */
  toHtml: (options?: BacktestHtmlOptions) => string;
  /** Browser helper: rasterize the SVG card into a 2x retina PNG Blob (`2400x1350` or `1440x1800`). */
  toPngBlob: (options?: BacktestCardOptions) => Promise<Blob>;
}

const TS_KEYS = ["ts", "timestamp", "time", "date", "datetime", "t"] as const;
const STANDARD_KEYS = new Set<string>([...TS_KEYS, "open", "high", "low", "close", "volume", "o", "h", "l", "c", "v"]);

function parseTimestampMs(raw: unknown, rowIndex: number): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    // Interpret small epoch seconds (< 1e11) as Unix seconds, otherwise milliseconds
    return Math.abs(raw) < 1e11 ? Math.round(raw * 1000) : Math.round(raw);
  }
  if (raw instanceof Date) {
    const ms = raw.getTime();
    if (Number.isFinite(ms)) return ms;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed);
      if (Number.isFinite(n)) return Math.abs(n) < 1e11 ? Math.round(n * 1000) : Math.round(n);
    }
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) return parsed;
  }
  throw new RangeError(`Row ${rowIndex}: invalid or missing timestamp (${String(raw)})`);
}

function toFiniteNumber(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw === "string") {
    const t = raw.trim();
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function parseCsvRows(csv: string): DataframeRowInput[] {
  const lines = csv
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(l => l.trim())
    .filter(Boolean);
  if (lines.length < 2) throw new RangeError("CSV dataframe must contain a header row and at least one data row.");
  const splitCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitCsvLine(lines[0]).map(h => h.replace(/^"|"$/g, "").trim());
  const rows: DataframeRowInput[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    const row: DataframeRowInput = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (!key) continue;
      const val = (cells[c] ?? "").replace(/^"|"$/g, "").trim();
      if (val === "") {
        row[key] = null;
      } else if (val === "true" || val === "false") {
        row[key] = val === "true";
      } else if (!TS_KEYS.includes(key.toLowerCase() as (typeof TS_KEYS)[number]) && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(val)) {
        row[key] = Number(val);
      } else {
        row[key] = val;
      }
    }
    rows.push(row);
  }
  return rows;
}

function normalizeToRows(input: DataframeInput): DataframeRowInput[] {
  if (typeof input === "string") return parseCsvRows(input);
  if (Array.isArray(input)) return input as DataframeRowInput[];
  if (input && typeof input === "object") {
    const cols = Object.entries(input as ColumnarDataframeInput);
    if (cols.length === 0) throw new RangeError("Columnar dataframe has no columns.");
    const length = cols[0][1].length;
    for (const [col, values] of cols) {
      if (!Array.isArray(values) || values.length !== length) {
        throw new RangeError(`Column "${col}" length (${values?.length ?? 0}) does not match length ${length}.`);
      }
    }
    const rows: DataframeRowInput[] = new Array(length);
    for (let i = 0; i < length; i++) {
      const row: DataframeRowInput = {};
      for (const [col, values] of cols) row[col] = values[i];
      rows[i] = row;
    }
    return rows;
  }
  throw new TypeError("Unsupported dataframe input: pass an array of rows, a columnar object, or a CSV string.");
}

/** Normalize row records, columnar objects, or CSV text into ascending, validated OHLCV + feature bars. */
export function parseDataframe(input: DataframeInput): DataframeBar[] {
  const rawRows = normalizeToRows(input);
  if (rawRows.length < 2) {
    throw new RangeError("Dataframe must contain at least 2 bars.");
  }

  const bars: DataframeBar[] = rawRows.map((row, idx) => {
    const lowerMap = new Map<string, unknown>();
    for (const [k, v] of Object.entries(row)) lowerMap.set(k.toLowerCase(), v);

    let tsRaw: unknown;
    for (const key of TS_KEYS) {
      if (lowerMap.has(key)) {
        tsRaw = lowerMap.get(key);
        break;
      }
    }
    const ts = parseTimestampMs(tsRaw, idx);
    const close = toFiniteNumber(lowerMap.get("close") ?? lowerMap.get("c"));
    if (close === null || close <= 0) {
      throw new RangeError(`Row ${idx}: close price must be a positive finite number.`);
    }
    const open = toFiniteNumber(lowerMap.get("open") ?? lowerMap.get("o")) ?? close;
    const rawHigh = toFiniteNumber(lowerMap.get("high") ?? lowerMap.get("h")) ?? Math.max(open, close);
    const rawLow = toFiniteNumber(lowerMap.get("low") ?? lowerMap.get("l")) ?? Math.min(open, close);
    const high = Math.max(rawHigh, open, close);
    const low = Math.min(rawLow, open, close);
    const volume = Math.max(0, toFiniteNumber(lowerMap.get("volume") ?? lowerMap.get("v")) ?? 0);

    const features: Record<string, number | string | boolean | null> = {};
    for (const [k, v] of Object.entries(row)) {
      if (STANDARD_KEYS.has(k.toLowerCase())) continue;
      if (typeof v === "number") features[k] = Number.isFinite(v) ? v : null;
      else if (typeof v === "boolean" || typeof v === "string" || v === null) features[k] = v;
      else if (v !== undefined) features[k] = String(v);
    }

    return {
      ts,
      iso: new Date(ts).toISOString(),
      open,
      high,
      low,
      close,
      volume,
      features,
    };
  });

  bars.sort((a, b) => a.ts - b.ts);
  return bars;
}

function detectIntervalLabel(bars: DataframeBar[]): { label: string; barsPerYear: number } {
  if (bars.length < 2) return { label: "1d", barsPerYear: 365 };
  const diffs: number[] = [];
  for (let i = 1; i < Math.min(bars.length, 64); i++) {
    const dt = bars[i].ts - bars[i - 1].ts;
    if (dt > 0) diffs.push(dt);
  }
  if (diffs.length === 0) return { label: "1d", barsPerYear: 365 };
  diffs.sort((a, b) => a - b);
  const medianMs = diffs[Math.floor(diffs.length / 2)];
  const mins = medianMs / 60_000;
  const yearMs = 365.25 * 24 * 60 * 60 * 1000;
  const barsPerYear = Math.max(1, yearMs / medianMs);

  if (mins <= 1.5) return { label: "1m", barsPerYear };
  if (mins <= 7) return { label: "5m", barsPerYear };
  if (mins <= 20) return { label: "15m", barsPerYear };
  if (mins <= 40) return { label: "30m", barsPerYear };
  if (mins <= 90) return { label: "1h", barsPerYear };
  if (mins <= 300) return { label: "4h", barsPerYear };
  if (mins <= 1800) return { label: "1d", barsPerYear: 365 };
  return { label: "1w", barsPerYear: 52 };
}

function readBarColumn(bar: DataframeBar, col: string): number | null {
  const lower = col.toLowerCase();
  if (lower === "close" || lower === "c") return bar.close;
  if (lower === "open" || lower === "o") return bar.open;
  if (lower === "high" || lower === "h") return bar.high;
  if (lower === "low" || lower === "l") return bar.low;
  if (lower === "volume" || lower === "v") return bar.volume;
  const val = bar.features[col];
  return toFiniteNumber(val);
}

function evalRuleOp(prev: number | null, cur: number | null, op: RuleOperator, threshold: number): boolean {
  if (cur === null) return false;
  switch (op) {
    case ">": return cur > threshold;
    case ">=": return cur >= threshold;
    case "<": return cur < threshold;
    case "<=": return cur <= threshold;
    case "cross_above": return prev !== null && prev <= threshold && cur > threshold;
    case "cross_below": return prev !== null && prev >= threshold && cur < threshold;
  }
}

function buildStrategyFromOptions(options: DataframeBacktestOptions): {
  fn: DataframeStrategyFn;
  strategyTitle: string;
  strategySubtitle: string;
} {
  if (options.strategy) {
    return {
      fn: options.strategy,
      strategyTitle: "Custom signal",
      strategySubtitle: "Callback strategy",
    };
  }
  if (options.signalColumn) {
    const col = options.signalColumn;
    return {
      fn: (bar) => {
        const raw = bar.features[col];
        if (typeof raw === "number") {
          if (raw > 0) return { side: "long", reason: `${col} = ${raw}` };
          if (raw < 0) return { side: "short", reason: `${col} = ${raw}` };
          return { side: "close", reason: `${col} = 0` };
        }
        if (typeof raw === "string") {
          const s = raw.trim().toLowerCase();
          if (s === "buy" || s === "long" || s === "1") return { side: "long", reason: `${col} = ${raw}` };
          if (s === "sell" || s === "short" || s === "-1") return { side: "short", reason: `${col} = ${raw}` };
          if (s === "close" || s === "flat" || s === "exit" || s === "0") return { side: "close", reason: `${col} = ${raw}` };
        }
        return null;
      },
      strategyTitle: `${col} signal`,
      strategySubtitle: "Precomputed column",
    };
  }
  if (options.rule) {
    const r = options.rule;
    const entrySide: TradeSide = r.side ?? "long";
    const opLabel = r.operator === "cross_above" ? "crosses above" : r.operator === "cross_below" ? "crosses below" : r.operator;
    return {
      fn: (bar, ctx) => {
        const prevBar = ctx.index > 0 ? ctx.history[ctx.index - 1] : null;
        if (ctx.position && r.exitColumn && r.exitOperator !== undefined && r.exitThreshold !== undefined) {
          const prevEx = prevBar ? readBarColumn(prevBar, r.exitColumn) : null;
          const curEx = readBarColumn(bar, r.exitColumn);
          if (evalRuleOp(prevEx, curEx, r.exitOperator, r.exitThreshold)) {
            return { side: "close", reason: `${r.exitColumn} ${r.exitOperator} ${r.exitThreshold}` };
          }
        }
        const prevVal = prevBar ? readBarColumn(prevBar, r.column) : null;
        const curVal = readBarColumn(bar, r.column);
        if (evalRuleOp(prevVal, curVal, r.operator, r.threshold)) {
          return {
            side: entrySide,
            sizePct: r.sizePct,
            leverage: r.leverage,
            takeProfitPct: r.takeProfitPct,
            stopLossPct: r.stopLossPct,
            holdBars: r.holdBars,
            reason: r.reason ?? `${r.column} ${opLabel} ${r.threshold}`,
          };
        }
        return null;
      },
      strategyTitle: `${r.column} ${opLabel} ${r.threshold}`,
      strategySubtitle: entrySide === "long" ? "Long entry rule" : "Short entry rule",
    };
  }
  throw new TypeError("Provide one of `strategy` (callback), `signalColumn`, or `rule`.");
}

function normalizeSignal(action: SignalAction): SignalOrder | null {
  if (!action) return null;
  if (typeof action === "string") {
    if (action === "buy" || action === "long") return { side: "long" };
    if (action === "sell" || action === "short") return { side: "short" };
    if (action === "close" || action === "flat") return { side: "close" };
    return null;
  }
  if (action.side === "long" || action.side === "short" || action.side === "close") {
    return action;
  }
  return null;
}

function computeSharpeAndSortino(
  equityCurve: [string, number][],
  barsPerYear: number,
): { sharpe: number | null; sortino: number | null } {
  if (equityCurve.length < 4) return { sharpe: null, sortino: null };
  const rets: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    const prev = equityCurve[i - 1][1];
    const cur = equityCurve[i][1];
    if (prev > 0 && Number.isFinite(cur)) rets.push((cur - prev) / prev);
  }
  if (rets.length < 3) return { sharpe: null, sortino: null };
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((s, r) => s + (r - mean) ** 2, 0) / Math.max(1, rets.length - 1);
  const std = Math.sqrt(variance);
  const downVals = rets.filter(r => r < 0);
  const downVar = downVals.length > 0
    ? downVals.reduce((s, r) => s + r * r, 0) / rets.length
    : 0;
  const downStd = Math.sqrt(downVar);
  const ann = Math.sqrt(barsPerYear);
  const sharpe = std > 1e-12 ? (mean / std) * ann : null;
  const sortino = downStd > 1e-12 ? (mean / downStd) * ann : null;
  return { sharpe, sortino };
}

function computeStats(
  initialCash: number,
  equityCurve: [string, number][],
  benchmarkCurve: [string, number][],
  trades: DataframeTrade[],
  totalFeesUsd: number,
  barsPerYear: number,
): { stats: DataframeBacktestStats; drawdownCurve: [string, number][] } {
  const endEquity = equityCurve[equityCurve.length - 1]?.[1] ?? initialCash;
  const buyHoldEquity = benchmarkCurve[benchmarkCurve.length - 1]?.[1] ?? initialCash;
  const pnlUsd = endEquity - initialCash;
  const returnPct = initialCash > 0 ? (pnlUsd / initialCash) * 100 : 0;
  const buyHoldPct = initialCash > 0 ? ((buyHoldEquity - initialCash) / initialCash) * 100 : 0;
  const alphaPct = returnPct - buyHoldPct;

  let peak = initialCash;
  let maxDrawdownPct = 0;
  const drawdownCurve: [string, number][] = [];
  for (const [iso, eq] of equityCurve) {
    if (eq > peak) peak = eq;
    const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;
    drawdownCurve.push([iso, dd]);
  }

  const { sharpe, sortino } = computeSharpeAndSortino(equityCurve, barsPerYear);
  const closedTrades = trades.length;
  const winningTrades = trades.filter(t => t.pnlUsd > 0);
  const losingTrades = trades.filter(t => t.pnlUsd <= 0);
  const wins = winningTrades.length;
  const losses = losingTrades.length;
  const winRatePct = closedTrades > 0 ? (wins / closedTrades) * 100 : null;
  const grossWin = winningTrades.reduce((s, t) => s + t.pnlUsd, 0);
  const grossLoss = Math.abs(losingTrades.reduce((s, t) => s + t.pnlUsd, 0));
  const profitFactor = closedTrades === 0 ? null : grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 99.99 : 0;
  const avgWinPct = wins > 0 ? winningTrades.reduce((s, t) => s + t.returnPct, 0) / wins : null;
  const avgLossPct = losses > 0 ? losingTrades.reduce((s, t) => s + t.returnPct, 0) / losses : null;
  const avgHoldBars = closedTrades > 0 ? trades.reduce((s, t) => s + t.holdBars, 0) / closedTrades : null;

  const spanYears = equityCurve.length >= 2
    ? Math.max(1 / 365, (Date.parse(equityCurve[equityCurve.length - 1][0]) - Date.parse(equityCurve[0][0])) / (365.25 * 86_400_000))
    : 1;
  const annReturn = returnPct / spanYears;
  const calmar = maxDrawdownPct > 0.01 ? annReturn / maxDrawdownPct : null;

  return {
    drawdownCurve,
    stats: {
      initialCash,
      endEquity,
      pnlUsd,
      returnPct,
      buyHoldEquity,
      buyHoldPct,
      alphaPct,
      maxDrawdownPct,
      sharpe,
      sortino,
      calmar,
      profitFactor,
      closedTrades,
      wins,
      losses,
      winRatePct,
      avgWinPct,
      avgLossPct,
      avgHoldBars,
      totalFeesUsd,
    },
  };
}

/**
 * Run a strictly causal backtest on an arbitrary custom OHLCV + feature dataframe and return
 * audited performance metrics, trade tape, walk-forward splits, and Defiance Quiet Ledger visual exporters.
 */
export function backtestDataframe(
  dataframe: DataframeInput,
  options: DataframeBacktestOptions,
): DataframeBacktestResult {
  const bars = parseDataframe(dataframe);
  const pair = options.pair.trim() || "CUSTOM";
  const initialCash = options.initialCash ?? 10_000;
  if (!Number.isFinite(initialCash) || initialCash <= 0) {
    throw new RangeError("initialCash must be a positive number.");
  }
  const defaultSizePct = Math.min(100, Math.max(1, options.sizePct ?? 100));
  const defaultLeverage = Math.max(0.1, options.leverage ?? 1);
  const feeBps = Math.max(0, options.feeBps ?? 5);
  const slippageBps = Math.max(0, options.slippageBps ?? 0);
  const totalCostRate = (feeBps + slippageBps) / 10_000;
  const fillOn = options.fillOn ?? "next_open";
  const allowFlip = options.allowFlip ?? true;

  const detected = detectIntervalLabel(bars);
  const interval = options.interval ?? detected.label;
  const { fn: strategyFn, strategyTitle, strategySubtitle } = buildStrategyFromOptions(options);

  const state: {
    cash: number;
    position: OpenPositionState | null;
    pendingOrder: SignalOrder | null;
    totalFeesUsd: number;
    nextTradeId: number;
  } = {
    cash: initialCash,
    position: null,
    pendingOrder: null,
    totalFeesUsd: 0,
    nextTradeId: 1,
  };

  const trades: DataframeTrade[] = [];
  const equityCurve: [string, number][] = [];
  const benchmarkCurve: [string, number][] = [];
  const firstClose = bars[0].close;

  const applyExecutionPrice = (rawPrice: number, side: TradeSide, isEntry: boolean): number => {
    const dir = (side === "long" && isEntry) || (side === "short" && !isEntry) ? 1 : -1;
    return rawPrice * (1 + dir * (slippageBps / 10_000));
  };

  const closePosition = (
    bar: DataframeBar,
    barIdx: number,
    rawExitPrice: number,
    exitReason: DataframeTrade["exitReason"],
  ) => {
    const pos = state.position;
    if (!pos) return;
    const exitPrice = applyExecutionPrice(rawExitPrice, pos.side, false);
    const direction = pos.side === "long" ? 1 : -1;
    const grossReturn = ((exitPrice - pos.entryPrice) / pos.entryPrice) * direction;
    const grossPnl = pos.notionalUsd * grossReturn;
    const exitNotional = Math.max(0, pos.notionalUsd + grossPnl);
    const entryFee = pos.notionalUsd * (feeBps / 10_000);
    const exitFee = exitNotional * (feeBps / 10_000);
    const netPnl = grossPnl - exitFee;
    state.cash = Math.max(0, state.cash + pos.sizeUsd + netPnl);
    state.totalFeesUsd += exitFee;

    const totalTradeFees = entryFee + exitFee;
    const netTradePnl = grossPnl - totalTradeFees;
    const returnPct = pos.sizeUsd > 0 ? (netTradePnl / pos.sizeUsd) * 100 : 0;

    trades.push({
      id: state.nextTradeId++,
      side: pos.side,
      entryTs: pos.entryTs,
      entryIso: pos.entryIso,
      exitTs: bar.ts,
      exitIso: bar.iso,
      entryPrice: pos.entryPrice,
      exitPrice,
      sizeUsd: pos.sizeUsd,
      notionalUsd: pos.notionalUsd,
      leverage: pos.leverage,
      pnlUsd: netTradePnl,
      returnPct,
      feesUsd: totalTradeFees,
      holdBars: Math.max(1, barIdx - pos.entryIndex),
      exitReason,
      triggerReason: pos.reason || strategyTitle,
    });
    state.position = null;
  };

  const openPosition = (bar: DataframeBar, barIdx: number, rawEntryPrice: number, order: SignalOrder) => {
    if (order.side !== "long" && order.side !== "short") return;
    if (state.cash <= 0) return;
    const sizePct = Math.min(100, Math.max(1, order.sizePct ?? defaultSizePct));
    const leverage = Math.max(0.1, order.leverage ?? defaultLeverage);
    const entryPrice = applyExecutionPrice(rawEntryPrice, order.side, true);
    const allocated = state.cash * (sizePct / 100);
    const notionalUsd = allocated * leverage;
    const entryFee = notionalUsd * (feeBps / 10_000);
    if (allocated <= entryFee) return;
    const sizeUsd = allocated - entryFee;
    state.cash -= allocated;
    state.totalFeesUsd += entryFee;

    state.position = {
      side: order.side,
      entryTs: bar.ts,
      entryIso: bar.iso,
      entryIndex: barIdx,
      entryPrice,
      sizeUsd,
      notionalUsd: sizeUsd * leverage,
      leverage,
      takeProfitPct: order.takeProfitPct ?? options.takeProfitPct,
      stopLossPct: order.stopLossPct ?? options.stopLossPct,
      holdBars: order.holdBars ?? options.holdBars,
      reason: order.reason,
    };
  };

  const markEquity = (price: number): number => {
    const pos = state.position;
    if (!pos) return state.cash;
    const dir = pos.side === "long" ? 1 : -1;
    const unrealized = pos.notionalUsd * (((price - pos.entryPrice) / pos.entryPrice) * dir);
    return Math.max(0, state.cash + pos.sizeUsd + unrealized);
  };

  const executeOrder = (bar: DataframeBar, barIdx: number, execPrice: number, order: SignalOrder) => {
    if (order.side === "close") {
      if (state.position) closePosition(bar, barIdx, execPrice, "signal");
      return;
    }
    if (state.position) {
      if (state.position.side === order.side) return;
      if (!allowFlip) return;
      closePosition(bar, barIdx, execPrice, "flip");
    }
    openPosition(bar, barIdx, execPrice, order);
  };

  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];

    // 1. Fill pending next_open signal at current bar's open
    if (state.pendingOrder && fillOn === "next_open") {
      executeOrder(bar, i, bar.open, state.pendingOrder);
      state.pendingOrder = null;
    }

    // 2. Check intrabar stop-loss / take-profit / hold-limit on open position
    const openPos = state.position;
    if (openPos) {
      const slPct = openPos.stopLossPct;
      const tpPct = openPos.takeProfitPct;
      let hitExit: { price: number; reason: DataframeTrade["exitReason"] } | null = null;

      if (openPos.side === "long") {
        const slPrice = slPct && slPct > 0 ? openPos.entryPrice * (1 - slPct / 100) : null;
        const tpPrice = tpPct && tpPct > 0 ? openPos.entryPrice * (1 + tpPct / 100) : null;
        if (slPrice !== null && bar.low <= slPrice) {
          hitExit = { price: Math.min(bar.open, slPrice), reason: "stop_loss" };
        } else if (tpPrice !== null && bar.high >= tpPrice) {
          hitExit = { price: Math.max(bar.open, tpPrice), reason: "take_profit" };
        }
      } else {
        const slPrice = slPct && slPct > 0 ? openPos.entryPrice * (1 + slPct / 100) : null;
        const tpPrice = tpPct && tpPct > 0 ? openPos.entryPrice * (1 - tpPct / 100) : null;
        if (slPrice !== null && bar.high >= slPrice) {
          hitExit = { price: Math.max(bar.open, slPrice), reason: "stop_loss" };
        } else if (tpPrice !== null && bar.low <= tpPrice) {
          hitExit = { price: Math.min(bar.open, tpPrice), reason: "take_profit" };
        }
      }

      if (hitExit) {
        closePosition(bar, i, hitExit.price, hitExit.reason);
      } else if (openPos.holdBars && openPos.holdBars > 0 && i - openPos.entryIndex >= openPos.holdBars) {
        closePosition(bar, i, bar.close, "hold_limit");
      }
    }

    // 3. Evaluate strategy strictly causally on bar `i` (only history 0..i visible)
    const curPos = state.position;
    const curEquity = markEquity(bar.close);
    const unrealizedPct = curPos
      ? (((bar.close - curPos.entryPrice) / curPos.entryPrice) * (curPos.side === "long" ? 1 : -1) * curPos.leverage * 100)
      : 0;
    const ctx: StrategyContext = {
      index: i,
      history: bars.slice(0, i + 1),
      position: curPos ? { ...curPos } : null,
      equity: curEquity,
      cash: state.cash,
      barsInPosition: curPos ? i - curPos.entryIndex : 0,
      unrealizedPct,
    };

    const signal = normalizeSignal(strategyFn(bar, ctx));
    if (signal) {
      if (fillOn === "close") {
        executeOrder(bar, i, bar.close, signal);
      } else if (i < bars.length - 1) {
        state.pendingOrder = signal;
      }
    }

    // 4. Record mark-to-market equity & Buy-and-Hold benchmark
    const closeEquity = markEquity(bar.close);
    equityCurve.push([bar.iso, closeEquity]);
    benchmarkCurve.push([bar.iso, initialCash * (bar.close / firstClose)]);
  }

  // Close any open position cleanly on the last bar close so trade stats are complete
  if (state.position) {
    closePosition(bars[bars.length - 1], bars.length - 1, bars[bars.length - 1].close, "end_of_data");
    equityCurve[equityCurve.length - 1] = [bars[bars.length - 1].iso, state.cash];
  }

  const { stats, drawdownCurve } = computeStats(
    initialCash,
    equityCurve,
    benchmarkCurve,
    trades,
    state.totalFeesUsd,
    detected.barsPerYear,
  );

  // Build rolling equal-window walk-forward fold breakdown
  const requestedFolds = options.walkForwardFolds ?? (bars.length >= 40 ? 4 : 0);
  const walkForwardFolds: WalkForwardFold[] = [];
  if (requestedFolds >= 2 && bars.length >= requestedFolds * 4) {
    const foldSize = Math.floor(bars.length / requestedFolds);
    for (let f = 0; f < requestedFolds; f++) {
      const startIdx = f * foldSize;
      const endIdx = f === requestedFolds - 1 ? bars.length - 1 : (f + 1) * foldSize - 1;
      const subEq = equityCurve.slice(startIdx, endIdx + 1);
      const subBench = benchmarkCurve.slice(startIdx, endIdx + 1);
      const eqStart = subEq[0][1];
      const eqEnd = subEq[subEq.length - 1][1];
      const bhStart = subBench[0][1];
      const bhEnd = subBench[subBench.length - 1][1];
      const fromTs = bars[startIdx].ts;
      const toTs = bars[endIdx].ts;
      const foldTrades = trades.filter(t => t.exitTs >= fromTs && t.exitTs <= toTs);
      const foldWins = foldTrades.filter(t => t.pnlUsd > 0).length;

      let fPeak = eqStart;
      let fDd = 0;
      for (const [, v] of subEq) {
        if (v > fPeak) fPeak = v;
        if (fPeak > 0) fDd = Math.max(fDd, ((fPeak - v) / fPeak) * 100);
      }
      const { sharpe: fSharpe } = computeSharpeAndSortino(subEq, detected.barsPerYear);

      walkForwardFolds.push({
        fold: f + 1,
        from: bars[startIdx].iso,
        through: bars[endIdx].iso,
        bars: endIdx - startIdx + 1,
        returnPct: eqStart > 0 ? ((eqEnd - eqStart) / eqStart) * 100 : 0,
        buyHoldPct: bhStart > 0 ? ((bhEnd - bhStart) / bhStart) * 100 : 0,
        maxDrawdownPct: fDd,
        sharpe: fSharpe,
        trades: foldTrades.length,
        winRatePct: foldTrades.length > 0 ? (foldWins / foldTrades.length) * 100 : null,
      });
    }
  }

  const name = (options.name?.trim() || `${pair} Custom Strategy`).slice(0, 60);
  const costNote = totalCostRate > 0 ? `${feeBps + slippageBps} bps cost` : "0 bps cost";
  const description = (
    options.description?.trim()
    || `Trades ${pair} on ${bars.length.toLocaleString("en-US")} ${interval} bars using ${strategyTitle} with ${defaultSizePct}% sizing and ${costNote}.`
  ).replace(/[:·—–]/g, " ").replace(/\s+/g, " ").trim();

  const sidesUsed = new Set(trades.map(t => t.side));
  const orderAction = sidesUsed.has("long") && sidesUsed.has("short")
    ? `Long & short ${pair}`
    : sidesUsed.has("short")
      ? `Short ${pair}`
      : `Buy ${pair}`;
  const orderSubParts = [`${Math.round(defaultSizePct)}%`];
  if (options.holdBars) orderSubParts.push(`${options.holdBars} bars`);
  if (feeBps > 0) orderSubParts.push(`${feeBps} bps`);

  const flow = {
    dataTitle: options.flow?.dataTitle ?? pair,
    dataSubtitle: options.flow?.dataSubtitle ?? `${bars.length} ${interval} bars`,
    ...(options.flow?.modelTitle ? { modelTitle: options.flow.modelTitle, modelSubtitle: options.flow.modelSubtitle ?? "Custom model" } : {}),
    strategyTitle: options.flow?.strategyTitle ?? strategyTitle,
    strategySubtitle: options.flow?.strategySubtitle ?? strategySubtitle,
    orderTitle: options.flow?.orderTitle ?? orderAction,
    orderSubtitle: options.flow?.orderSubtitle ?? orderSubParts.join(", "),
  };

  const result: DataframeBacktestResult = {
    pair,
    name,
    description,
    interval,
    from: bars[0].iso,
    through: bars[bars.length - 1].iso,
    barsCount: bars.length,
    feeBps,
    slippageBps,
    fillOn,
    stats,
    equityCurve,
    benchmarkCurve,
    drawdownCurve,
    bars,
    trades,
    walkForwardFolds,
    flow,
    toSvg: (cardOpts) => renderBacktestCardSvg(result, cardOpts),
    toHtml: (htmlOpts) => renderBacktestReportHtml(result, htmlOpts),
    toPngBlob: (cardOpts) => svgToPngBlob(renderBacktestCardSvg(result, cardOpts)),
  };

  return result;
}
