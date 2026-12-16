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
export type FeeTier = "maker" | "taker";
export type OrderType = "market" | "limit";
export type FundingRateUnit = "decimal" | "pct" | "bps";

/** Declarative partial take-profit target (e.g. close 30% at +3% and move stop to breakeven). */
export interface TakeProfitTarget {
  /** Favorable price move in percent from entry (e.g. `3` for +3% price move). */
  profitPct?: number;
  /** Favorable price move in ATR multiples from entry (e.g. `2` for +2 ATR). */
  atrMultiple?: number;
  /** Explicit target price level. */
  price?: number;
  /** Percentage of position to close when target hits (`1..100`). */
  closePct: number;
  /** When `true`, `closePct` is measured against initial entry size (e.g. TP1 30% + TP2 30% + trail 40%). Default `false` (percent of remaining). */
  ofInitial?: boolean;
  /** Automatically move protective stop to breakeven after this target fills. */
  moveStopToBreakeven?: boolean;
  /** Activate trailing stop (if configured) after this target fills. */
  activateTrailingStop?: boolean;
  /** Optional fee tier override for this TP fill (defaults to `tpFeeTier`). */
  feeTier?: FeeTier;
  /** Optional reason recorded on the trade tape. */
  reason?: string;
}

export type SignalOrder = {
  side: TradeSide | "close" | "reduce" | "update";
  /** Fraction of current equity to allocate as margin (`0.01..100`, default uses backtest `sizePct`). */
  sizePct?: number;
  /** Optional fixed USD margin allocation (overrides `sizePct` when set, capped at available cash). */
  sizeUsd?: number;
  /** For `side: "reduce"`, percentage of remaining position to close (`0.01..100`, default `100`). */
  pct?: number;
  /** For `side: "reduce"`, percentage of initial position size to close (`0.01..100`, clamped to remaining). */
  pctOfInitial?: number;
  /** Position leverage multiplier (`> 0`, default uses `leverageColumn` or backtest `leverage`). */
  leverage?: number;
  /** Order execution type: `"limit"` uses `makerFeeBps` and zero slippage; `"market"` uses `takerFeeBps` + `slippageBps`. */
  orderType?: OrderType;
  /** Explicit fee tier override (`"maker"` or `"taker"`). */
  feeTier?: FeeTier;
  /** Take-profit threshold in percent of entry price (e.g. `6` for `+6%`). */
  takeProfitPct?: number;
  /** Stop-loss threshold in percent of entry price (e.g. `3` for `-3%`). */
  stopLossPct?: number;
  /** Explicit take-profit price level. */
  takeProfitPrice?: number;
  /** Explicit stop-loss price level. */
  stopLossPrice?: number;
  /** Take-profit distance in ATR multiples from entry price. */
  takeProfitAtr?: number;
  /** Stop-loss distance in ATR multiples from entry price. */
  stopLossAtr?: number;
  /** Trailing stop distance in percent behind peak favorable price. */
  trailingStopPct?: number;
  /** Trailing stop distance in ATR multiples behind peak favorable price. */
  trailingStopAtr?: number;
  /** Optional favorable move % required before trailing stop activates. */
  trailingActivationPct?: number;
  /** Favorable move % that automatically moves stop to breakeven. */
  breakevenTriggerPct?: number;
  /** Offset % above/below entry when breakeven triggers (default `0`). */
  breakevenOffsetPct?: number;
  /** For `side: "reduce"` or `"update"`, immediately lock protective stop to breakeven. */
  moveStopToBreakeven?: boolean;
  /** Per-trade declarative partial take-profit ladder. */
  takeProfitTargets?: ReadonlyArray<TakeProfitTarget>;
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
  positionId: number;
  side: TradeSide;
  entryTs: number;
  entryIso: string;
  entryIndex: number;
  entryPrice: number;
  /** Current remaining margin in USD. */
  sizeUsd: number;
  /** Original margin at entry in USD. */
  initialSizeUsd: number;
  /** Current remaining notional exposure in USD (`sizeUsd * leverage`). */
  notionalUsd: number;
  /** Original notional exposure at entry in USD. */
  initialNotionalUsd: number;
  /** Remaining fraction of original position (`0..100`). */
  remainingPct: number;
  leverage: number;
  entryFeeTier: FeeTier;
  /** Highest high observed since entry (causal — updated after bar stop checks). */
  highWaterPrice: number;
  /** Lowest low observed since entry (causal — updated after bar stop checks). */
  lowWaterPrice: number;
  /** Active effective stop price (from static, breakeven, or trailing stop), or `null`. */
  currentStopPrice: number | null;
  /** Active effective take-profit price, or `null`. */
  currentTakeProfitPrice: number | null;
  /** Estimated isolated-margin liquidation price (`null` when 1x or liquidation disabled). */
  liquidationPrice: number | null;
  breakevenActive: boolean;
  trailingActive: boolean;
  /** Cumulative net funding accrued on the remaining position (positive = paid, negative = earned). */
  accruedFundingUsd: number;
  /** Number of partial exits executed on this position so far. */
  partialExitsCount: number;
  takeProfitPct?: number;
  stopLossPct?: number;
  stopLossPrice?: number;
  takeProfitPrice?: number;
  trailingStopPct?: number;
  trailingStopAtr?: number;
  trailingActivationPct?: number;
  breakevenTriggerPct?: number;
  breakevenOffsetPct?: number;
  holdBars?: number;
  reason?: string;
}

/** Strictly causal context passed to callback strategies on bar `index`. */
export interface StrategyContext {
  /** Zero-based index of the current bar. */
  readonly index: number;
  /** Read-only slice of bars from `0` through `index` (no future bars exposed). */
  readonly history: ReadonlyArray<DataframeBar>;
  /** Previous bar (`null` on bar `0`), zero-allocation helper. */
  readonly prevBar: DataframeBar | null;
  /** Currently open position, or `null` when flat. */
  readonly position: Readonly<OpenPositionState> | null;
  /** Current mark-to-market equity in USD. */
  readonly equity: number;
  /** Unallocated cash balance in USD. */
  readonly cash: number;
  /** Bars elapsed since entering the current position (`0` when flat). */
  readonly barsInPosition: number;
  /** Unrealized return in percent on margin for the current position (`0` when flat). */
  readonly unrealizedPct: number;
  /** Unlevered price move in percent from entry in trade direction (`0` when flat). */
  readonly priceMovePct: number;
  /** Strictly causal ATR on bar `index` (computed from `atrPeriod` or read from `atrColumn`), or `null` during warmup. */
  readonly atr: number | null;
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
  sizeUsd?: number;
  leverage?: number;
  orderType?: OrderType;
  feeTier?: FeeTier;
  takeProfitPct?: number;
  stopLossPct?: number;
  takeProfitAtr?: number;
  stopLossAtr?: number;
  trailingStopPct?: number;
  trailingStopAtr?: number;
  trailingActivationPct?: number;
  breakevenTriggerPct?: number;
  breakevenOffsetPct?: number;
  takeProfitTargets?: ReadonlyArray<TakeProfitTarget>;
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
  /** Default position margin allocation percent of equity (`0.01..100`, default `100`). */
  sizePct?: number;
  /** Optional default fixed USD margin allocation per trade (overrides `sizePct` when set). */
  sizeUsd?: number;
  /** Default leverage multiplier (`> 0`, e.g. `10` for 10x perps; default `1`). */
  leverage?: number;
  /** Optional dataframe column providing per-trade leverage on entry (e.g. `"lev"`). */
  leverageColumn?: string;
  /** Default fee per fill side in basis points when `makerFeeBps`/`takerFeeBps` are not set (default `5`). */
  feeBps?: number;
  /** Maker fee per fill side in basis points (e.g. `2`). Defaults to `feeBps`. */
  makerFeeBps?: number;
  /** Taker fee per fill side in basis points (e.g. `4`). Defaults to `feeBps`. */
  takerFeeBps?: number;
  /** Default entry fee tier (`"taker"` by default; overridden by `orderType: "limit"` or `order.feeTier`). */
  entryFeeTier?: FeeTier;
  /** Default signal/stop exit fee tier (`"taker"` by default). */
  exitFeeTier?: FeeTier;
  /** Default take-profit exit fee tier (`"maker"` when `makerFeeBps` is set, otherwise `"taker"`). */
  tpFeeTier?: FeeTier;
  /** Slippage per market fill side in basis points (default `0`; limit orders incur `0` slippage). */
  slippageBps?: number;
  /** Constant perpetual funding rate per funding interval in bps (positive = longs pay shorts; default `0`). */
  fundingRateBps?: number;
  /** Optional dataframe column containing funding rates (e.g. `"funding_rate"`). */
  fundingRateColumn?: string;
  /** Unit of `fundingRateColumn`: `"decimal"` (default, `0.0001` = 1 bp), `"pct"` (`0.01` = 1 bp), or `"bps"` (`1` = 1 bp). */
  fundingRateUnit?: FundingRateUnit;
  /** Funding settlement cadence in hours (default `8` for 8h perps; use `1` for Hyperliquid/Lighter hourly funding). */
  fundingIntervalHours?: number;
  /** Default static take-profit percent of entry price (optional). */
  takeProfitPct?: number;
  /** Default static stop-loss percent of entry price (optional). */
  stopLossPct?: number;
  /** Default take-profit distance in ATR multiples from entry (optional). */
  takeProfitAtr?: number;
  /** Default stop-loss distance in ATR multiples from entry (optional). */
  stopLossAtr?: number;
  /** Default trailing stop distance in percent behind peak favorable price (optional). */
  trailingStopPct?: number;
  /** Default trailing stop distance in ATR multiples behind peak favorable price (optional). */
  trailingStopAtr?: number;
  /** Optional favorable price move % required before trailing stop activates. */
  trailingActivationPct?: number;
  /** Favorable price move % that automatically moves protective stop to breakeven (optional). */
  breakevenTriggerPct?: number;
  /** Offset % from entry price when breakeven triggers (default `0`). */
  breakevenOffsetPct?: number;
  /** Declarative multi-level partial take-profit targets (e.g. TP1 30%, TP2 30%, trail remaining 40%). */
  takeProfitTargets?: ReadonlyArray<TakeProfitTarget>;
  /** ATR calculation period in bars (default `14`). */
  atrPeriod?: number;
  /** Optional precomputed ATR column in the dataframe. */
  atrColumn?: string;
  /** Enable isolated-margin liquidation checks when `leverage > 1` (default `true`). */
  enableLiquidation?: boolean;
  /** Maintenance margin rate in percent for liquidation calculation (default `0.5`). */
  maintenanceMarginPct?: number;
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

export type TradeExitReason =
  | "signal"
  | "partial_exit"
  | "take_profit"
  | "stop_loss"
  | "trailing_stop"
  | "breakeven_stop"
  | "liquidation"
  | "hold_limit"
  | "flip"
  | "end_of_data";

export interface DataframeTrade {
  id: number;
  /** Parent position ID grouping partial exits with the final close of the same trade. */
  positionId: number;
  side: TradeSide;
  /** `true` when this fill closed only part of the position. */
  isPartial: boolean;
  /** Percentage of the initial position closed by this fill (`0..100`). */
  closedPct: number;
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
  /** Net perpetual funding paid (positive) or earned (negative) on this trade slice in USD. */
  fundingUsd: number;
  entryFeeTier: FeeTier;
  exitFeeTier: FeeTier;
  holdBars: number;
  exitReason: TradeExitReason;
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
  /** Win rate in percent (`0..100`), or `null` when `trades === 0`. */
  winRatePct: number | null;
  /** Alias for `winRatePct` (`0..100`), or `null` when `trades === 0`. */
  winRate: number | null;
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
  /** Total closed trade fills (including partial exits). */
  closedTrades: number;
  /** Distinct positions closed. */
  completedPositions: number;
  /** Count of partial scale-out fills. */
  partialExits: number;
  /** Count of isolated-margin liquidations. */
  liquidations: number;
  wins: number;
  losses: number;
  /** Win rate in percent (`0..100`), or `null` when `closedTrades === 0`. */
  winRatePct: number | null;
  /** Alias for `winRatePct` (`0..100`), matching the value rendered on exported SVG cards. */
  winRate: number | null;
  avgWinPct: number | null;
  avgLossPct: number | null;
  avgHoldBars: number | null;
  avgLeverage: number | null;
  maxLeverage: number | null;
  totalFeesUsd: number;
  /** Total net funding paid (positive) or earned (negative) across all trades in USD. */
  totalFundingUsd: number;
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
  makerFeeBps: number;
  takerFeeBps: number;
  slippageBps: number;
  leverage: number;
  fundingRateBps: number;
  fundingIntervalHours: number;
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
    const rawOpen = toFiniteNumber(lowerMap.get("open") ?? lowerMap.get("o"));
    const open = rawOpen !== null && rawOpen > 0 ? rawOpen : close;
    const rawHigh = toFiniteNumber(lowerMap.get("high") ?? lowerMap.get("h")) ?? Math.max(open, close);
    const rawLow = toFiniteNumber(lowerMap.get("low") ?? lowerMap.get("l")) ?? Math.min(open, close);
    const high = Math.max(rawHigh, open, close);
    const low = Math.min(rawLow > 0 ? rawLow : Math.min(open, close), open, close);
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

function computeCausalAtr(bars: DataframeBar[], period: number, atrColumn?: string): (number | null)[] {
  const out: (number | null)[] = new Array(bars.length).fill(null);
  if (atrColumn) {
    for (let i = 0; i < bars.length; i++) {
      const v = readBarColumn(bars[i], atrColumn);
      out[i] = v !== null && v > 0 ? v : null;
    }
    return out;
  }
  const p = Math.max(1, Math.round(period));
  let trSum = 0;
  let prevAtr: number | null = null;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const prevClose = i > 0 ? bars[i - 1].close : b.open;
    const tr = Math.max(b.high - b.low, Math.abs(b.high - prevClose), Math.abs(b.low - prevClose));
    if (i < p - 1) {
      trSum += tr;
      out[i] = null;
    } else if (i === p - 1) {
      trSum += tr;
      prevAtr = trSum / p;
      out[i] = prevAtr;
    } else {
      prevAtr = ((prevAtr ?? tr) * (p - 1) + tr) / p;
      out[i] = prevAtr;
    }
  }
  return out;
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
        const prevBar = ctx.prevBar;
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
            sizeUsd: r.sizeUsd,
            leverage: r.leverage,
            orderType: r.orderType,
            feeTier: r.feeTier,
            takeProfitPct: r.takeProfitPct,
            stopLossPct: r.stopLossPct,
            takeProfitAtr: r.takeProfitAtr,
            stopLossAtr: r.stopLossAtr,
            trailingStopPct: r.trailingStopPct,
            trailingStopAtr: r.trailingStopAtr,
            trailingActivationPct: r.trailingActivationPct,
            breakevenTriggerPct: r.breakevenTriggerPct,
            breakevenOffsetPct: r.breakevenOffsetPct,
            takeProfitTargets: r.takeProfitTargets,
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
    const s = action.trim().toLowerCase();
    if (s === "buy" || s === "long") return { side: "long" };
    if (s === "sell" || s === "short") return { side: "short" };
    if (s === "close" || s === "flat") return { side: "close" };
    return null;
  }
  const rawSide = String(action.side ?? "").trim().toLowerCase();
  if (rawSide === "buy" || rawSide === "long") return { ...action, side: "long" };
  if (rawSide === "sell" || rawSide === "short") return { ...action, side: "short" };
  if (rawSide === "close" || rawSide === "flat") return { ...action, side: "close" };
  if (rawSide === "reduce" || rawSide === "partial" || rawSide === "scale_out") return { ...action, side: "reduce" };
  if (rawSide === "update" || rawSide === "modify") return { ...action, side: "update" };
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
  totalFundingUsd: number,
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
  const positionIds = new Set(trades.map(t => t.positionId));
  const completedPositions = positionIds.size;
  const partialExits = trades.filter(t => t.isPartial).length;
  const liquidations = trades.filter(t => t.exitReason === "liquidation").length;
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
  const avgLeverage = closedTrades > 0 ? trades.reduce((s, t) => s + t.leverage, 0) / closedTrades : null;
  const maxLeverage = closedTrades > 0 ? trades.reduce((m, t) => Math.max(m, t.leverage), 0) : null;

  const spanYears = equityCurve.length >= 2
    ? Math.max(1 / 365, (Date.parse(equityCurve[equityCurve.length - 1][0]) - Date.parse(equityCurve[0][0])) / (365.25 * 86_400_000))
    : 1;
  const ratio = initialCash > 0 ? endEquity / initialCash : 0;
  const annReturn = ratio > 0 && spanYears >= 0.25
    ? (Math.pow(ratio, 1 / spanYears) - 1) * 100
    : returnPct / spanYears;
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
      completedPositions,
      partialExits,
      liquidations,
      wins,
      losses,
      winRatePct,
      winRate: winRatePct,
      avgWinPct,
      avgLossPct,
      avgHoldBars,
      avgLeverage,
      maxLeverage,
      totalFeesUsd,
      totalFundingUsd,
    },
  };
}

interface InternalPosition extends OpenPositionState {
  remainingEntryFeeUsd: number;
  takeProfitTargets: TakeProfitTarget[];
  hitTargets: Set<number>;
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
  const defaultSizePct = Math.min(100, Math.max(0.01, options.sizePct ?? 100));
  const defaultLeverage = Math.max(0.1, options.leverage ?? 1);
  const baseFeeBps = Math.max(0, options.feeBps ?? 5);
  const makerFeeBps = Math.max(0, options.makerFeeBps ?? baseFeeBps);
  const takerFeeBps = Math.max(0, options.takerFeeBps ?? baseFeeBps);
  const defaultEntryFeeTier: FeeTier = options.entryFeeTier ?? "taker";
  const defaultExitFeeTier: FeeTier = options.exitFeeTier ?? "taker";
  const defaultTpFeeTier: FeeTier = options.tpFeeTier ?? (options.makerFeeBps !== undefined ? "maker" : defaultExitFeeTier);
  const slippageBps = Math.max(0, options.slippageBps ?? 0);
  const constantFundingRateBps = Number.isFinite(options.fundingRateBps ?? 0) ? (options.fundingRateBps ?? 0) : 0;
  const fundingRateColumn = options.fundingRateColumn;
  const fundingRateUnit: FundingRateUnit = options.fundingRateUnit ?? "decimal";
  const fundingIntervalHours = Math.max(0.25, options.fundingIntervalHours ?? 8);
  const fundingIntervalMs = fundingIntervalHours * 3_600_000;
  const enableLiquidation = options.enableLiquidation ?? true;
  const maintenanceMarginRate = Math.max(0, (options.maintenanceMarginPct ?? 0.5) / 100);
  const fillOn = options.fillOn ?? "next_open";
  const allowFlip = options.allowFlip ?? true;
  const atrPeriod = Math.max(1, Math.round(options.atrPeriod ?? 14));
  const atrSeries = computeCausalAtr(bars, atrPeriod, options.atrColumn);

  const detected = detectIntervalLabel(bars);
  const interval = options.interval ?? detected.label;
  const { fn: strategyFn, strategyTitle, strategySubtitle } = buildStrategyFromOptions(options);

  const state: {
    cash: number;
    position: InternalPosition | null;
    pendingOrder: SignalOrder | null;
    totalFeesUsd: number;
    totalFundingUsd: number;
    nextTradeId: number;
    nextPositionId: number;
  } = {
    cash: initialCash,
    position: null,
    pendingOrder: null,
    totalFeesUsd: 0,
    totalFundingUsd: 0,
    nextTradeId: 1,
    nextPositionId: 1,
  };

  const trades: DataframeTrade[] = [];
  const equityCurve: [string, number][] = [];
  const benchmarkCurve: [string, number][] = [];
  const firstClose = bars[0].close;

  const feeRateFor = (tier: FeeTier): number => (tier === "maker" ? makerFeeBps : takerFeeBps) / 10_000;

  const resolveFeeTier = (order: SignalOrder | undefined, fallback: FeeTier): FeeTier => {
    if (order?.feeTier) return order.feeTier;
    if (order?.orderType === "limit") return "maker";
    if (order?.orderType === "market") return "taker";
    return fallback;
  };

  const applyExecutionPrice = (rawPrice: number, side: TradeSide, isEntry: boolean, tier: FeeTier): number => {
    if (tier === "maker" || slippageBps <= 0) return rawPrice;
    const dir = (side === "long" && isEntry) || (side === "short" && !isEntry) ? 1 : -1;
    return rawPrice * (1 + dir * (slippageBps / 10_000));
  };

  const readFundingRateDecimal = (bar: DataframeBar): number => {
    if (fundingRateColumn) {
      const raw = readBarColumn(bar, fundingRateColumn);
      if (raw !== null) {
        if (fundingRateUnit === "bps") return raw / 10_000;
        if (fundingRateUnit === "pct") return raw / 100;
        return raw;
      }
    }
    return constantFundingRateBps / 10_000;
  };

  const computeLiquidationPrice = (pos: InternalPosition): number | null => {
    if (!enableLiquidation || pos.leverage <= 1 || pos.notionalUsd <= 0) return null;
    const dir = pos.side === "long" ? 1 : -1;
    const effectiveMargin = pos.sizeUsd - pos.accruedFundingUsd;
    const liqMove = effectiveMargin / pos.notionalUsd - maintenanceMarginRate;
    if (liqMove <= 0) return pos.entryPrice;
    const px = pos.entryPrice * (1 - dir * liqMove);
    return px > 0 ? px : null;
  };

  const computeEffectiveStop = (
    pos: InternalPosition,
    barAtr: number | null,
  ): { price: number; reason: "stop_loss" | "trailing_stop" | "breakeven_stop" } | null => {
    const dir = pos.side === "long" ? 1 : -1;
    const candidates: Array<{ price: number; reason: "stop_loss" | "trailing_stop" | "breakeven_stop" }> = [];
    if (pos.stopLossPrice !== undefined && Number.isFinite(pos.stopLossPrice) && pos.stopLossPrice > 0) {
      candidates.push({ price: pos.stopLossPrice, reason: "stop_loss" });
    }
    if (pos.stopLossPct !== undefined && pos.stopLossPct > 0) {
      const p = pos.entryPrice * (1 - dir * (pos.stopLossPct / 100));
      if (p > 0) candidates.push({ price: p, reason: "stop_loss" });
    }
    if (pos.breakevenActive) {
      const off = pos.breakevenOffsetPct ?? 0;
      const p = pos.entryPrice * (1 + dir * (off / 100));
      if (p > 0) candidates.push({ price: p, reason: "breakeven_stop" });
    }
    if (pos.trailingActive && pos.trailingStopPct !== undefined && pos.trailingStopPct > 0) {
      const p = pos.side === "long"
        ? pos.highWaterPrice * (1 - pos.trailingStopPct / 100)
        : pos.lowWaterPrice * (1 + pos.trailingStopPct / 100);
      if (p > 0) candidates.push({ price: p, reason: "trailing_stop" });
    }
    if (pos.trailingActive && pos.trailingStopAtr !== undefined && pos.trailingStopAtr > 0 && barAtr !== null && barAtr > 0) {
      const p = pos.side === "long"
        ? pos.highWaterPrice - pos.trailingStopAtr * barAtr
        : pos.lowWaterPrice + pos.trailingStopAtr * barAtr;
      if (p > 0) candidates.push({ price: p, reason: "trailing_stop" });
    }
    if (candidates.length === 0) return null;
    return pos.side === "long"
      ? candidates.reduce((best, c) => (c.price > best.price ? c : best))
      : candidates.reduce((best, c) => (c.price < best.price ? c : best));
  };

  const computeEffectiveTakeProfit = (pos: InternalPosition): number | null => {
    const dir = pos.side === "long" ? 1 : -1;
    const candidates: number[] = [];
    if (pos.takeProfitPrice !== undefined && Number.isFinite(pos.takeProfitPrice) && pos.takeProfitPrice > 0) {
      candidates.push(pos.takeProfitPrice);
    }
    if (pos.takeProfitPct !== undefined && pos.takeProfitPct > 0) {
      const p = pos.entryPrice * (1 + dir * (pos.takeProfitPct / 100));
      if (p > 0) candidates.push(p);
    }
    if (candidates.length === 0) return null;
    return pos.side === "long" ? Math.min(...candidates) : Math.max(...candidates);
  };

  const syncDerivedPositionFields = (pos: InternalPosition, barAtr: number | null) => {
    pos.currentStopPrice = computeEffectiveStop(pos, barAtr)?.price ?? null;
    pos.currentTakeProfitPrice = computeEffectiveTakeProfit(pos);
    pos.liquidationPrice = computeLiquidationPrice(pos);
    pos.remainingPct = pos.initialSizeUsd > 0 ? Math.max(0, Math.min(100, (pos.sizeUsd / pos.initialSizeUsd) * 100)) : 0;
  };

  const reducePosition = (
    bar: DataframeBar,
    barIdx: number,
    rawExitPrice: number,
    fractionOfRemaining: number,
    exitReason: TradeExitReason,
    exitFeeTier: FeeTier,
    overrideTriggerReason?: string,
  ) => {
    const pos = state.position;
    if (!pos) return;
    const frac = Math.min(1, Math.max(0, fractionOfRemaining));
    if (frac <= 1e-9) return;
    const isFullClose = frac >= 0.999999;
    const actualFrac = isFullClose ? 1 : frac;

    const exitPrice = exitReason === "liquidation"
      ? rawExitPrice
      : applyExecutionPrice(rawExitPrice, pos.side, false, exitFeeTier);
    const direction = pos.side === "long" ? 1 : -1;

    const closedSize = pos.sizeUsd * actualFrac;
    const closedNotional = pos.notionalUsd * actualFrac;
    const closedEntryFee = pos.remainingEntryFeeUsd * actualFrac;
    const closedFunding = pos.accruedFundingUsd * actualFrac;
    const closedPct = pos.initialSizeUsd > 0 ? (closedSize / pos.initialSizeUsd) * 100 : 100;

    let netTradePnl: number;
    let exitFee: number;
    if (exitReason === "liquidation") {
      exitFee = closedNotional * feeRateFor("taker");
      // Isolated margin wiped on liquidation (cash returned = 0).
      netTradePnl = -(closedSize + closedEntryFee);
    } else {
      const grossReturn = ((exitPrice - pos.entryPrice) / pos.entryPrice) * direction;
      const grossPnl = closedNotional * grossReturn;
      const exitNotional = Math.max(0, closedNotional + grossPnl);
      exitFee = exitNotional * feeRateFor(exitFeeTier);
      const released = Math.max(0, closedSize + grossPnl - closedFunding - exitFee);
      state.cash += released;
      netTradePnl = released - closedSize - closedEntryFee;
    }

    state.totalFeesUsd += exitFee;
    state.totalFundingUsd += closedFunding;
    const totalTradeFees = closedEntryFee + exitFee;
    const returnPct = closedSize > 0 ? (netTradePnl / closedSize) * 100 : 0;

    trades.push({
      id: state.nextTradeId++,
      positionId: pos.positionId,
      side: pos.side,
      isPartial: !isFullClose,
      closedPct: Number(closedPct.toFixed(2)),
      entryTs: pos.entryTs,
      entryIso: pos.entryIso,
      exitTs: bar.ts,
      exitIso: bar.iso,
      entryPrice: pos.entryPrice,
      exitPrice,
      sizeUsd: closedSize,
      notionalUsd: closedNotional,
      leverage: pos.leverage,
      pnlUsd: netTradePnl,
      returnPct,
      feesUsd: totalTradeFees,
      fundingUsd: closedFunding,
      entryFeeTier: pos.entryFeeTier,
      exitFeeTier,
      holdBars: Math.max(1, barIdx - pos.entryIndex),
      exitReason,
      triggerReason: overrideTriggerReason || pos.reason || strategyTitle,
    });

    if (isFullClose) {
      state.position = null;
    } else {
      pos.sizeUsd = Math.max(0, pos.sizeUsd - closedSize);
      pos.notionalUsd = Math.max(0, pos.notionalUsd - closedNotional);
      pos.remainingEntryFeeUsd = Math.max(0, pos.remainingEntryFeeUsd - closedEntryFee);
      pos.accruedFundingUsd -= closedFunding;
      pos.partialExitsCount += 1;
      syncDerivedPositionFields(pos, atrSeries[barIdx]);
    }
  };

  const applyPositionUpdate = (pos: InternalPosition, order: SignalOrder, barAtr: number | null) => {
    const dir = pos.side === "long" ? 1 : -1;
    if (order.stopLossPrice !== undefined) pos.stopLossPrice = order.stopLossPrice;
    if (order.takeProfitPrice !== undefined) pos.takeProfitPrice = order.takeProfitPrice;
    if (order.stopLossPct !== undefined) pos.stopLossPct = order.stopLossPct;
    if (order.takeProfitPct !== undefined) pos.takeProfitPct = order.takeProfitPct;
    if (order.stopLossAtr !== undefined && barAtr !== null && barAtr > 0) {
      pos.stopLossPrice = Math.max(1e-9, pos.entryPrice - dir * order.stopLossAtr * barAtr);
    }
    if (order.takeProfitAtr !== undefined && barAtr !== null && barAtr > 0) {
      pos.takeProfitPrice = Math.max(1e-9, pos.entryPrice + dir * order.takeProfitAtr * barAtr);
    }
    if (order.trailingStopPct !== undefined) {
      pos.trailingStopPct = order.trailingStopPct;
      if (pos.trailingActivationPct === undefined) pos.trailingActive = true;
    }
    if (order.trailingStopAtr !== undefined) {
      pos.trailingStopAtr = order.trailingStopAtr;
      if (pos.trailingActivationPct === undefined) pos.trailingActive = true;
    }
    if (order.trailingActivationPct !== undefined) pos.trailingActivationPct = order.trailingActivationPct;
    if (order.breakevenTriggerPct !== undefined) pos.breakevenTriggerPct = order.breakevenTriggerPct;
    if (order.breakevenOffsetPct !== undefined) pos.breakevenOffsetPct = order.breakevenOffsetPct;
    if (order.moveStopToBreakeven) pos.breakevenActive = true;
    if (order.holdBars !== undefined) pos.holdBars = order.holdBars;
    syncDerivedPositionFields(pos, barAtr);
  };

  const openPosition = (bar: DataframeBar, barIdx: number, rawEntryPrice: number, order: SignalOrder) => {
    if (order.side !== "long" && order.side !== "short") return;
    if (state.cash <= 0) return;

    const colLev = options.leverageColumn ? readBarColumn(bar, options.leverageColumn) : null;
    const leverage = Math.max(0.1, order.leverage ?? (colLev !== null && colLev > 0 ? colLev : defaultLeverage));
    const entryFeeTier = resolveFeeTier(order, defaultEntryFeeTier);
    const entryFeeRate = feeRateFor(entryFeeTier);
    const entryPrice = applyExecutionPrice(rawEntryPrice, order.side, true, entryFeeTier);

    const requestedUsd = order.sizeUsd ?? options.sizeUsd;
    const allocated = requestedUsd !== undefined && Number.isFinite(requestedUsd) && requestedUsd > 0
      ? Math.min(state.cash, requestedUsd)
      : state.cash * (Math.min(100, Math.max(0.01, order.sizePct ?? defaultSizePct)) / 100);
    if (allocated <= 0) return;

    // Exact margin + entry fee split: sizeUsd + (sizeUsd * leverage * entryFeeRate) = allocated.
    const sizeUsd = allocated / (1 + leverage * entryFeeRate);
    const notionalUsd = sizeUsd * leverage;
    const entryFee = allocated - sizeUsd;
    if (sizeUsd <= 0) return;

    state.cash = Math.max(0, state.cash - allocated);
    state.totalFeesUsd += entryFee;

    const dir = order.side === "long" ? 1 : -1;
    const barAtr = atrSeries[barIdx];
    const slAtr = order.stopLossAtr ?? options.stopLossAtr;
    const tpAtr = order.takeProfitAtr ?? options.takeProfitAtr;
    const initSlPrice = order.stopLossPrice
      ?? (slAtr !== undefined && slAtr > 0 && barAtr !== null && barAtr > 0 ? Math.max(1e-9, entryPrice - dir * slAtr * barAtr) : undefined);
    const initTpPrice = order.takeProfitPrice
      ?? (tpAtr !== undefined && tpAtr > 0 && barAtr !== null && barAtr > 0 ? Math.max(1e-9, entryPrice + dir * tpAtr * barAtr) : undefined);

    const trailingStopPct = order.trailingStopPct ?? options.trailingStopPct;
    const trailingStopAtr = order.trailingStopAtr ?? options.trailingStopAtr;
    const trailingActivationPct = order.trailingActivationPct ?? options.trailingActivationPct;
    const hasTrailing = (trailingStopPct !== undefined && trailingStopPct > 0) || (trailingStopAtr !== undefined && trailingStopAtr > 0);
    const rawTargets = order.takeProfitTargets ?? options.takeProfitTargets ?? [];

    const pos: InternalPosition = {
      positionId: state.nextPositionId++,
      side: order.side,
      entryTs: bar.ts,
      entryIso: bar.iso,
      entryIndex: barIdx,
      entryPrice,
      sizeUsd,
      initialSizeUsd: sizeUsd,
      notionalUsd,
      initialNotionalUsd: notionalUsd,
      remainingPct: 100,
      leverage,
      entryFeeTier,
      remainingEntryFeeUsd: entryFee,
      highWaterPrice: entryPrice,
      lowWaterPrice: entryPrice,
      currentStopPrice: null,
      currentTakeProfitPrice: null,
      liquidationPrice: null,
      breakevenActive: false,
      trailingActive: hasTrailing && !(trailingActivationPct !== undefined && trailingActivationPct > 0),
      accruedFundingUsd: 0,
      partialExitsCount: 0,
      takeProfitPct: order.takeProfitPct ?? options.takeProfitPct,
      stopLossPct: order.stopLossPct ?? options.stopLossPct,
      stopLossPrice: initSlPrice,
      takeProfitPrice: initTpPrice,
      trailingStopPct,
      trailingStopAtr,
      trailingActivationPct,
      breakevenTriggerPct: order.breakevenTriggerPct ?? options.breakevenTriggerPct,
      breakevenOffsetPct: order.breakevenOffsetPct ?? options.breakevenOffsetPct,
      holdBars: order.holdBars ?? options.holdBars,
      reason: order.reason,
      takeProfitTargets: rawTargets.map(t => ({ ...t })),
      hitTargets: new Set<number>(),
    };
    syncDerivedPositionFields(pos, barAtr);
    state.position = pos;
  };

  const markEquity = (price: number): number => {
    const pos = state.position;
    if (!pos) return state.cash;
    const dir = pos.side === "long" ? 1 : -1;
    const unrealized = pos.notionalUsd * (((price - pos.entryPrice) / pos.entryPrice) * dir);
    return Math.max(0, state.cash + Math.max(0, pos.sizeUsd + unrealized - pos.accruedFundingUsd));
  };

  const executeOrder = (bar: DataframeBar, barIdx: number, execPrice: number, order: SignalOrder) => {
    const barAtr = atrSeries[barIdx];
    if (order.side === "update") {
      if (state.position) applyPositionUpdate(state.position, order, barAtr);
      return;
    }
    if (order.side === "reduce") {
      const pos = state.position;
      if (!pos) return;
      const tier = resolveFeeTier(order, defaultExitFeeTier);
      let frac = 1;
      if (order.pctOfInitial !== undefined && Number.isFinite(order.pctOfInitial) && order.pctOfInitial > 0) {
        const targetSize = pos.initialSizeUsd * (Math.min(100, order.pctOfInitial) / 100);
        frac = pos.sizeUsd > 0 ? Math.min(1, targetSize / pos.sizeUsd) : 1;
      } else if (order.pct !== undefined && Number.isFinite(order.pct) && order.pct > 0) {
        frac = Math.min(1, order.pct / 100);
      }
      reducePosition(bar, barIdx, execPrice, frac, frac >= 0.999999 ? "signal" : "partial_exit", tier, order.reason);
      if (state.position) {
        applyPositionUpdate(state.position, order, barAtr);
      }
      return;
    }
    if (order.side === "close") {
      if (state.position) {
        reducePosition(bar, barIdx, execPrice, 1, "signal", resolveFeeTier(order, defaultExitFeeTier));
      }
      return;
    }
    if (state.position) {
      if (state.position.side === order.side) return;
      if (!allowFlip) return;
      reducePosition(bar, barIdx, execPrice, 1, "flip", resolveFeeTier(order, defaultExitFeeTier));
    }
    openPosition(bar, barIdx, execPrice, order);
  };

  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];
    const barAtr = atrSeries[i];

    // 1. Fill pending next_open signal at current bar's open
    if (state.pendingOrder && fillOn === "next_open") {
      executeOrder(bar, i, bar.open, state.pendingOrder);
      state.pendingOrder = null;
    }

    // 2. Accrue perpetual funding on UTC settlement boundaries while holding a position
    if (state.position && i > state.position.entryIndex) {
      const prevTs = bars[i - 1].ts;
      const crossings = Math.floor(bar.ts / fundingIntervalMs) - Math.floor(prevTs / fundingIntervalMs);
      if (crossings > 0) {
        const rate = readFundingRateDecimal(bar);
        if (rate !== 0) {
          const dir = state.position.side === "long" ? 1 : -1;
          state.position.accruedFundingUsd += state.position.notionalUsd * rate * dir * crossings;
          syncDerivedPositionFields(state.position, barAtr);
        }
      }
    }

    // 3. Check liquidation, protective stops, partial TP ladder, full TP, and hold limit (strictly causal)
    const openPos = state.position;
    if (openPos) {
      const dir = openPos.side === "long" ? 1 : -1;

      // 3a. Isolated-margin liquidation check
      const liqPrice = computeLiquidationPrice(openPos);
      const isLiquidated = liqPrice !== null && (
        (openPos.side === "long" && bar.low <= liqPrice) ||
        (openPos.side === "short" && bar.high >= liqPrice)
      );

      if (isLiquidated && liqPrice !== null) {
        const execLiq = openPos.side === "long" ? Math.min(bar.open, liqPrice) : Math.max(bar.open, liqPrice);
        reducePosition(bar, i, execLiq, 1, "liquidation", "taker");
      } else {
        // 3b. Protective stop check (using prior highWater/lowWater — zero intrabar lookahead!)
        const effStop = computeEffectiveStop(openPos, barAtr);
        const stopHit = effStop !== null && (
          (openPos.side === "long" && bar.low <= effStop.price) ||
          (openPos.side === "short" && bar.high >= effStop.price)
        );
        if (stopHit && effStop !== null) {
          const execStop = openPos.side === "long"
            ? Math.min(bar.open, effStop.price)
            : Math.max(bar.open, effStop.price);
          reducePosition(bar, i, execStop, 1, effStop.reason, defaultExitFeeTier);
        } else {
          // 3c. Declarative partial take-profit targets
          if (state.position && state.position.takeProfitTargets.length > 0) {
            for (let tIdx = 0; tIdx < state.position.takeProfitTargets.length; tIdx++) {
              const cur = state.position;
              if (!cur) break;
              if (cur.hitTargets.has(tIdx)) continue;
              const target = cur.takeProfitTargets[tIdx];
              let targetPrice: number | null = null;
              if (target.price !== undefined && target.price > 0) {
                targetPrice = target.price;
              } else if (target.atrMultiple !== undefined && target.atrMultiple > 0 && barAtr !== null && barAtr > 0) {
                targetPrice = cur.entryPrice + dir * target.atrMultiple * barAtr;
              } else if (target.profitPct !== undefined && target.profitPct > 0) {
                targetPrice = cur.entryPrice * (1 + dir * (target.profitPct / 100));
              }
              if (targetPrice === null || targetPrice <= 0) continue;
              const hit = cur.side === "long" ? bar.high >= targetPrice : bar.low <= targetPrice;
              if (!hit) continue;

              cur.hitTargets.add(tIdx);
              const execTp = cur.side === "long" ? Math.max(bar.open, targetPrice) : Math.min(bar.open, targetPrice);
              let frac = Math.min(1, Math.max(0, target.closePct / 100));
              if (target.ofInitial && cur.sizeUsd > 0) {
                frac = Math.min(1, (cur.initialSizeUsd * (target.closePct / 100)) / cur.sizeUsd);
              }
              const tier = target.feeTier ?? defaultTpFeeTier;
              reducePosition(
                bar,
                i,
                execTp,
                frac,
                frac >= 0.999999 ? "take_profit" : "partial_exit",
                tier,
                target.reason ?? `TP${tIdx + 1} hit`,
              );
              if (state.position) {
                if (target.moveStopToBreakeven) state.position.breakevenActive = true;
                if (target.activateTrailingStop) state.position.trailingActive = true;
                syncDerivedPositionFields(state.position, barAtr);
              }
            }
          }

          // 3d. Full take-profit check
          const curAfterTargets = state.position;
          if (curAfterTargets) {
            const tpPrice = computeEffectiveTakeProfit(curAfterTargets);
            const tpHit = tpPrice !== null && (
              (curAfterTargets.side === "long" && bar.high >= tpPrice) ||
              (curAfterTargets.side === "short" && bar.low <= tpPrice)
            );
            if (tpHit && tpPrice !== null) {
              const execTp = curAfterTargets.side === "long" ? Math.max(bar.open, tpPrice) : Math.min(bar.open, tpPrice);
              reducePosition(bar, i, execTp, 1, "take_profit", defaultTpFeeTier);
            } else if (curAfterTargets.holdBars && curAfterTargets.holdBars > 0 && i - curAfterTargets.entryIndex >= curAfterTargets.holdBars) {
              reducePosition(bar, i, bar.close, 1, "hold_limit", defaultExitFeeTier);
            }
          }

          // 3e. Update causal high-water / low-water & breakeven/trailing activation AFTER bar's stop checks
          if (state.position) {
            const p = state.position;
            p.highWaterPrice = Math.max(p.highWaterPrice, bar.high);
            p.lowWaterPrice = Math.min(p.lowWaterPrice, bar.low);
            const bestPrice = p.side === "long" ? p.highWaterPrice : p.lowWaterPrice;
            const favorableMovePct = ((bestPrice - p.entryPrice) / p.entryPrice) * dir * 100;
            if (!p.breakevenActive && p.breakevenTriggerPct !== undefined && p.breakevenTriggerPct > 0 && favorableMovePct >= p.breakevenTriggerPct) {
              p.breakevenActive = true;
            }
            if (!p.trailingActive && p.trailingActivationPct !== undefined && p.trailingActivationPct > 0 && favorableMovePct >= p.trailingActivationPct) {
              p.trailingActive = true;
            }
            syncDerivedPositionFields(p, barAtr);
          }
        }
      }
    }

    // 4. Evaluate strategy strictly causally on bar `i` (lazy history slice to stay O(N) on large frames)
    const curPos = state.position;
    const curEquity = markEquity(bar.close);
    const priceMovePct = curPos
      ? ((bar.close - curPos.entryPrice) / curPos.entryPrice) * (curPos.side === "long" ? 1 : -1) * 100
      : 0;
    const unrealizedPct = curPos ? priceMovePct * curPos.leverage : 0;
    let cachedHistory: ReadonlyArray<DataframeBar> | null = null;
    const barIdx = i;
    const posSnapshot: Readonly<OpenPositionState> | null = curPos
      ? {
          positionId: curPos.positionId,
          side: curPos.side,
          entryTs: curPos.entryTs,
          entryIso: curPos.entryIso,
          entryIndex: curPos.entryIndex,
          entryPrice: curPos.entryPrice,
          sizeUsd: curPos.sizeUsd,
          initialSizeUsd: curPos.initialSizeUsd,
          notionalUsd: curPos.notionalUsd,
          initialNotionalUsd: curPos.initialNotionalUsd,
          remainingPct: curPos.remainingPct,
          leverage: curPos.leverage,
          entryFeeTier: curPos.entryFeeTier,
          highWaterPrice: curPos.highWaterPrice,
          lowWaterPrice: curPos.lowWaterPrice,
          currentStopPrice: curPos.currentStopPrice,
          currentTakeProfitPrice: curPos.currentTakeProfitPrice,
          liquidationPrice: curPos.liquidationPrice,
          breakevenActive: curPos.breakevenActive,
          trailingActive: curPos.trailingActive,
          accruedFundingUsd: curPos.accruedFundingUsd,
          partialExitsCount: curPos.partialExitsCount,
          takeProfitPct: curPos.takeProfitPct,
          stopLossPct: curPos.stopLossPct,
          stopLossPrice: curPos.stopLossPrice,
          takeProfitPrice: curPos.takeProfitPrice,
          trailingStopPct: curPos.trailingStopPct,
          trailingStopAtr: curPos.trailingStopAtr,
          trailingActivationPct: curPos.trailingActivationPct,
          breakevenTriggerPct: curPos.breakevenTriggerPct,
          breakevenOffsetPct: curPos.breakevenOffsetPct,
          holdBars: curPos.holdBars,
          reason: curPos.reason,
        }
      : null;

    const ctx: StrategyContext = {
      index: barIdx,
      get history(): ReadonlyArray<DataframeBar> {
        if (!cachedHistory) cachedHistory = bars.slice(0, barIdx + 1);
        return cachedHistory;
      },
      prevBar: barIdx > 0 ? bars[barIdx - 1] : null,
      position: posSnapshot,
      equity: curEquity,
      cash: state.cash,
      barsInPosition: curPos ? barIdx - curPos.entryIndex : 0,
      unrealizedPct,
      priceMovePct,
      atr: barAtr,
    };

    const signal = normalizeSignal(strategyFn(bar, ctx));
    if (signal) {
      if (signal.side === "update") {
        if (state.position) applyPositionUpdate(state.position, signal, barAtr);
      } else if (fillOn === "close") {
        executeOrder(bar, i, bar.close, signal);
      } else if (i < bars.length - 1) {
        state.pendingOrder = signal;
      }
    }

    // 5. Record mark-to-market equity & Buy-and-Hold benchmark
    const closeEquity = markEquity(bar.close);
    equityCurve.push([bar.iso, closeEquity]);
    benchmarkCurve.push([bar.iso, initialCash * (bar.close / firstClose)]);
  }

  // Close any open position cleanly on the last bar close so trade stats are complete
  if (state.position) {
    reducePosition(bars[bars.length - 1], bars.length - 1, bars[bars.length - 1].close, 1, "end_of_data", defaultExitFeeTier);
    equityCurve[equityCurve.length - 1] = [bars[bars.length - 1].iso, state.cash];
  }

  const { stats, drawdownCurve } = computeStats(
    initialCash,
    equityCurve,
    benchmarkCurve,
    trades,
    state.totalFeesUsd,
    state.totalFundingUsd,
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
      const foldWinRate = foldTrades.length > 0 ? (foldWins / foldTrades.length) * 100 : null;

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
        winRatePct: foldWinRate,
        winRate: foldWinRate,
      });
    }
  }

  const name = (options.name?.trim() || `${pair} Custom Strategy`).slice(0, 60);
  const feeNote = makerFeeBps !== takerFeeBps
    ? `${makerFeeBps}/${takerFeeBps} bps maker/taker`
    : `${takerFeeBps + slippageBps} bps cost`;
  const effectiveLev = stats.avgLeverage ?? defaultLeverage;
  const levNote = effectiveLev > 1.05 ? ` at ${Number(effectiveLev.toFixed(1))}x` : "";
  const description = (
    options.description?.trim()
    || `Trades ${pair} on ${bars.length.toLocaleString("en-US")} ${interval} bars using ${strategyTitle} with ${defaultSizePct}% sizing${levNote} and ${feeNote}.`
  ).replace(/[:·—–]/g, " ").replace(/\s+/g, " ").trim();

  const sidesUsed = new Set(trades.map(t => t.side));
  const orderAction = sidesUsed.has("long") && sidesUsed.has("short")
    ? `Long & short ${pair}`
    : sidesUsed.has("short")
      ? `Short ${pair}`
      : `Buy ${pair}`;
  const orderSubParts = [effectiveLev > 1.05 ? `${Math.round(defaultSizePct)}% at ${Number(effectiveLev.toFixed(1))}x` : `${Math.round(defaultSizePct)}%`];
  if (options.holdBars) orderSubParts.push(`${options.holdBars} bars`);
  if (makerFeeBps !== takerFeeBps) orderSubParts.push(`${makerFeeBps}/${takerFeeBps} bps`);
  else if (takerFeeBps > 0) orderSubParts.push(`${takerFeeBps} bps`);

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
    feeBps: takerFeeBps,
    makerFeeBps,
    takerFeeBps,
    slippageBps,
    leverage: defaultLeverage,
    fundingRateBps: constantFundingRateBps,
    fundingIntervalHours,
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
