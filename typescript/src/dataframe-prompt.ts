import type {
  DataframeBacktestOptions,
  DataframeBar,
  DataframeStrategyFn,
  OrderType,
  RuleOperator,
  SignalOrder,
  StrategyContext,
  TakeProfitTarget,
  TradeSide,
} from "./dataframe.js";

export interface PromptCondition {
  observable: string;
  operator: RuleOperator;
  threshold?: number;
  rhsObservable?: string;
}

export interface PromptEntryRule {
  side: TradeSide;
  matchAll: boolean;
  conditions: PromptCondition[];
}

export interface CompiledPromptPlan {
  prompt: string;
  summary: string;
  entryRules: PromptEntryRule[];
  exitConditions: PromptCondition[];
  exitMatchAll?: boolean;
  signalColumn?: string;
  leverage?: number;
  leverageColumn?: string;
  sizePct?: number;
  sizeUsd?: number;
  feeBps?: number;
  makerFeeBps?: number;
  takerFeeBps?: number;
  slippageBps?: number;
  fundingRateBps?: number;
  fundingRateColumn?: string;
  fundingIntervalHours?: number;
  stopLossPct?: number;
  stopLossAtr?: number;
  takeProfitPct?: number;
  takeProfitAtr?: number;
  trailingStopPct?: number;
  trailingStopAtr?: number;
  breakevenTriggerPct?: number;
  takeProfitTargets: TakeProfitTarget[];
  holdBars?: number;
  entryOrderType?: OrderType;
  derivedColumns: string[];
}

const normKey = (s: string) => s.replace(/[^a-z0-9]/gi, "").toLowerCase();

function extractNumberAt(s: string): { value: number; end: number } | null {
  const m = /^\s*([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)/.exec(s);
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(v) ? { value: v, end: m[0].length } : null;
}

function extractNumberBefore(s: string): number | null {
  const m = /([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*$/.exec(s.trimEnd());
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(v) ? v : null;
}

function medianBarMs(bars: ReadonlyArray<DataframeBar>): number {
  const diffs: number[] = [];
  for (let i = 1; i < bars.length; i++) diffs.push(bars[i].ts - bars[i - 1].ts);
  diffs.sort((a, b) => a - b);
  return Math.max(1000, diffs[Math.floor(diffs.length / 2)] ?? 3_600_000);
}

function availableColumns(bars: ReadonlyArray<DataframeBar>): string[] {
  const cols = ["open", "high", "low", "close", "volume"];
  const seen = new Set<string>();
  for (const bar of bars) for (const key of Object.keys(bar.features)) seen.add(key);
  return [...cols, ...Array.from(seen).sort()];
}

function matchColumn(raw: string, columns: string[]): string | undefined {
  const cleaned = raw.trim().replace(/^[(),.;]+|[(),.;]+$/g, "");
  if (!cleaned) return undefined;
  if (cleaned.toLowerCase() === "price") return "close";
  if (columns.includes(cleaned)) return cleaned;
  const target = normKey(cleaned);
  const matches = target ? columns.filter(c => normKey(c) === target) : [];
  return matches.length === 1 ? matches[0] : undefined;
}

function parseDerivedObservable(raw: string, columns: string[]): string | undefined {
  const cleaned = raw.trim().replace(/^[,.;]+|[,.;]+$/g, "");
  const exact = columns.find(c => c.toLowerCase() === cleaned.toLowerCase());
  if (exact) return exact;
  const lower = cleaned.toLowerCase();
  const matchWindow = (prefixes: string[], def: number): number | null => {
    for (const p of prefixes) {
      if (lower === p) return def;
      const m = new RegExp(`^${p}(?:\\((\\d+)\\)|_?(\\d+))$`).exec(lower);
      if (m) {
        const n = Number(m[1] ?? m[2]);
        if (n >= 1 && n <= 500) return n;
      }
    }
    return null;
  };
  let w = matchWindow(["rsi"], 14);
  if (w !== null) return `__rsi_${w}`;
  w = matchWindow(["sma"], 20);
  if (w !== null) return `__sma_${w}`;
  w = matchWindow(["ema"], 20);
  if (w !== null) return `__ema_${w}`;
  w = matchWindow(["ret", "return", "mom"], 1);
  if (w !== null) return `__ret_${w}`;
  w = matchWindow(["zscore", "z_score", "z-score", "bb_z"], 20);
  if (w !== null) return `__zscore_${w}`;
  w = matchWindow(["vol_z", "volz"], 20);
  if (w !== null) return `__vol_z_${w}`;
  return matchColumn(cleaned, columns);
}

function findPercentAfter(lower: string, phrases: string[]): number | undefined {
  for (const p of phrases) {
    const pos = lower.indexOf(p);
    if (pos === -1) continue;
    const after = lower.slice(pos + p.length).replace(/^\s*(?:of|by|at|to|:)?\s*/, "");
    const num = extractNumberAt(after);
    if (!num) continue;
    const tail = after.slice(num.end).trimStart();
    if (/^(?:%|pct|percent)\b|^%/.test(tail)) return Math.abs(num.value);
  }
  return undefined;
}

function findAtrAfter(lower: string, phrases: string[]): number | undefined {
  for (const p of phrases) {
    const pos = lower.indexOf(p);
    if (pos === -1) continue;
    const after = lower.slice(pos + p.length).replace(/^\s*(?:of|by|at)?\s*/, "");
    const num = extractNumberAt(after);
    if (!num) continue;
    const tail = after.slice(num.end).trimStart().replace(/^x\s*/, "");
    if (tail.startsWith("atr")) return Math.abs(num.value);
  }
  return undefined;
}

function findPercentBefore(lower: string, keyword: string): number | undefined {
  const re = new RegExp(`([+-]?\\d+(?:\\.\\d+)?)\\s*(?:%|pct|percent)\\s+${keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
  const m = re.exec(lower);
  return m ? Math.abs(Number(m[1])) : undefined;
}

function findAtrBefore(lower: string, keyword: string): number | undefined {
  const re = new RegExp(`([+-]?\\d+(?:\\.\\d+)?)\\s*x?\\s*atr\\s+${keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
  const m = re.exec(lower);
  return m ? Math.abs(Number(m[1])) : undefined;
}

function findBps(lower: string, keywords: string[]): number | undefined {
  for (const kw of keywords) {
    const esc = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m1 = new RegExp(`([+-]?\\d+(?:\\.\\d+)?)\\s*bps?\\s+${esc}`, "i").exec(lower);
    if (m1) return Number(m1[1]);
    const m2 = new RegExp(`${esc}\\s*(?:of|at|:)?\\s*([+-]?\\d+(?:\\.\\d+)?)\\s*bps?`, "i").exec(lower);
    if (m2) return Number(m2[1]);
  }
  return undefined;
}

function parseTakeProfitTargets(lower: string): TakeProfitTarget[] {
  const targets: TakeProfitTarget[] = [];
  const re = /(\d+(?:\.\d+)?)\s*%\s+at\s+\+?(\d+(?:\.\d+)?)\s*%/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(lower)) !== null) {
    const closePct = Number(m[1]);
    const profitPct = Number(m[2]);
    if (!(closePct > 0 && closePct <= 100 && profitPct > 0)) throw new RangeError("Invalid take-profit target.");
    const before = lower.slice(0, m.index);
    const clauseBefore = before.split(/[,;]/).pop() ?? before;
    if (/breakeven|break even|stop|leverage/.test(clauseBefore)) continue;
    const afterClause = lower.slice(m.index + m[0].length, m.index + m[0].length + 64).split(/[,;]/)[0] ?? "";
    const moveStopToBreakeven = /breakeven|break[- ]even/.test(afterClause);
    const activateTrailingStop = /(?:activate|enable|start)\s+trail/.test(afterClause);
    targets.push({
      profitPct,
      closePct,
      ofInitial: true,
      moveStopToBreakeven,
      activateTrailingStop,
      feeTier: "maker",
      reason: `TP${targets.length + 1} hit`,
    });
  }
  return targets;
}

const OP_PATTERNS: Array<[string, RuleOperator]> = [
  ["crosses above", "cross_above"],
  ["cross above", "cross_above"],
  ["crosses over", "cross_above"],
  ["crosses below", "cross_below"],
  ["cross below", "cross_below"],
  ["crosses under", "cross_below"],
  [">=", ">="],
  ["<=", "<="],
  ["at least", ">="],
  ["at most", "<="],
  ["greater than", ">"],
  ["less than", "<"],
  ["drops below", "<"],
  ["falls below", "<"],
  ["rises above", ">"],
  ["breaks above", ">"],
  ["above", ">"],
  ["below", "<"],
  ["over", ">"],
  ["under", "<"],
  [">", ">"],
  ["<", "<"],
];

function parseConditionFragment(fragment: string, columns: string[]): PromptCondition | null {
  const cleaned = fragment.trim();
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();

  for (const [sym, operator] of OP_PATTERNS) {
    const pos = lower.indexOf(sym);
    if (pos === -1) continue;
    const lhsTokens = cleaned.slice(0, pos).trim().split(/\s+/).filter(Boolean);
    let obs: string | undefined;
    for (let k = Math.min(3, lhsTokens.length); k >= 1; k--) {
      obs = parseDerivedObservable(lhsTokens.slice(lhsTokens.length - k).join(" "), columns);
      if (obs) break;
    }
    if (!obs) continue;
    const rhsRaw = cleaned.slice(pos + sym.length).trim();
    const num = extractNumberAt(rhsRaw);
    if (num) return { observable: obs, operator, threshold: num.value };
    const rhsTokens = rhsRaw.split(/\s+/).filter(Boolean);
    for (let k = Math.min(2, rhsTokens.length); k >= 1; k--) {
      const rhsObs = parseDerivedObservable(rhsTokens.slice(0, k).join(" "), columns);
      if (rhsObs) return { observable: obs, operator, rhsObservable: rhsObs };
    }
  }

  for (const w of ["drop", "dip", "drawdown", "selloff", "pullback", "crash"]) {
    if (lower.includes(w)) {
      const pct = findPercentBefore(lower, w) ?? findPercentAfter(lower, [w, "drops", "dips", "falls"]);
      if (pct !== undefined) return { observable: "__ret_1", operator: "<=", threshold: -Math.abs(pct) };
    }
  }
  for (const w of ["rally", "spike", "pump", "surge", "gain", "breakout"]) {
    if (lower.includes(w)) {
      const pct = findPercentBefore(lower, w) ?? findPercentAfter(lower, [w, "rises", "jumps", "surges"]);
      if (pct !== undefined) return { observable: "__ret_1", operator: ">=", threshold: Math.abs(pct) };
    }
  }
  return null;
}

function inferSide(text: string): TradeSide {
  const lower = text.toLowerCase();
  const shortIdx = Math.min(...["short", "sell", "fade"].map(w => { const i = lower.indexOf(w); return i === -1 ? Infinity : i; }));
  const longIdx = Math.min(...["long", "buy"].map(w => { const i = lower.indexOf(w); return i === -1 ? Infinity : i; }));
  return shortIdx < longIdx ? "short" : "long";
}

function formatObservable(obs: string): string {
  if (obs.startsWith("__rsi_")) return `RSI(${obs.slice(6)})`;
  if (obs.startsWith("__sma_")) return `SMA(${obs.slice(6)})`;
  if (obs.startsWith("__ema_")) return `EMA(${obs.slice(6)})`;
  if (obs.startsWith("__ret_")) return `Return(${obs.slice(6)})%`;
  if (obs.startsWith("__zscore_")) return `Z-Score(${obs.slice(9)})`;
  if (obs.startsWith("__vol_z_")) return `Vol Z(${obs.slice(8)})`;
  return obs;
}

export function compileDataframePrompt(bars: ReadonlyArray<DataframeBar>, prompt: string): CompiledPromptPlan {
  const trimmed = prompt.trim().replace(/×/g, "x").replace(/≥/g, ">=").replace(/≤/g, "<=");
  if (!trimmed) throw new RangeError("prompt must not be empty.");
  const columns = availableColumns(bars);
  const lower = trimmed.toLowerCase();
  const barMs = medianBarMs(bars);

  let leverage: number | undefined;
  let leverageColumn: string | undefined;
  const levColMatch = /leverage\s+from\s+([a-z0-9_.-]+)/i.exec(trimmed);
  if (levColMatch) {
    leverageColumn = matchColumn(levColMatch[1], columns);
    if (!leverageColumn) throw new RangeError("Unknown leverage column " + levColMatch[1]);
  } else {
    const lev = /([+-]?\d+(?:\.\d+)?)\s*x(?![a-z0-9]|\s*atr)/i.exec(lower)
      ?? /leverage\s*(?:of|at|:)?\s*([+-]?\d+(?:\.\d+)?)/i.exec(lower);
    if (lev) {
      leverage = Number(lev[1]);
      if (!(leverage >= 0.1 && leverage <= 200)) throw new RangeError("Leverage must be between 0.1 and 200.");
    }
  }

  const sizePct = findPercentAfter(lower, ["size ", "margin ", "position size "])
    ?? findPercentBefore(lower, "size")
    ?? findPercentBefore(lower, "margin");
  const usdMatch = /\$\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/.exec(lower);
  const sizeUsd = usdMatch ? Number(usdMatch[0].replace(/[$,\s]/g, "")) : undefined;

  if (sizePct !== undefined && !(sizePct >= 0.01 && sizePct <= 100)) throw new RangeError("Invalid margin percentage.");
  if (sizeUsd !== undefined && !(sizeUsd > 0)) throw new RangeError("Invalid margin amount.");
  const makerFeeBps = findBps(lower, ["maker fee", "maker"]);
  const takerFeeBps = findBps(lower, ["taker fee", "taker"]);
  const feeBps = makerFeeBps === undefined && takerFeeBps === undefined ? findBps(lower, ["fees", "fee", "cost"]) : undefined;
  const slippageBps = findBps(lower, ["slippage", "slip"]);
  // Associate the rate and its cadence before parsing either, so "4h funding" cannot silently become 8h.
  const cadence = /(\d+(?:\.\d+)?)\s*-?(?:h|hours?|hrs?)\s+funding\b/.exec(lower);
  const recurring = /\bfunding(?:\s+rate)?(?:\s+from\s+[\w.-]+)?(?:\s+[+-]?\d+(?:\.\d+)?\s*bps?)?\s+every\s+(\d+(?:\.\d+)?)\s*(?:h|hours?|hrs?)\b/.exec(lower);
  const fundingRateBps = findBps(cadence ? lower.replace(cadence[0], "funding") : lower, ["hourly funding", "funding rate", "funding"]);
  if (cadence && recurring && Number(cadence[1]) !== Number(recurring[1])) throw new RangeError("Conflicting funding intervals.");
  const hours = cadence?.[1] ?? recurring?.[1];
  const fundingIntervalHours = hours ? Number(hours) : lower.includes("hourly funding") ? 1 : undefined;
  let fundingRateColumn: string | undefined;
  const frColMatch = /funding(?:\s+rate)?\s+from\s+([a-z0-9_.-]+)/i.exec(trimmed);
  if (frColMatch) {
    fundingRateColumn = matchColumn(frColMatch[1], columns);
    if (!fundingRateColumn) throw new RangeError("Unknown funding column " + frColMatch[1]);
  } else if (fundingRateBps === undefined && (/(?:with|include)\s+funding\b/.test(lower) || fundingIntervalHours !== undefined)) {
    fundingRateColumn = matchColumn("funding_rate", columns) ?? matchColumn("funding", columns);
    if (!fundingRateColumn) throw new RangeError("Specify a funding rate in bps or an available funding column.");
  }

  const trailingStopPct = findPercentAfter(lower, ["trailing stop", "trail remaining", "trail runner", "trail by", "trail"])
    ?? findPercentBefore(lower, "trailing stop")
    ?? findPercentBefore(lower, "trailing");
  const trailingStopAtr = findAtrAfter(lower, ["trailing stop", "trail by", "trail"])
    ?? findAtrBefore(lower, "trailing stop")
    ?? findAtrBefore(lower, "trailing");
  const breakevenTriggerPct = findPercentAfter(lower, ["breakeven at", "break even at", "move stop to breakeven at"]);
  const stopLossPct = findPercentAfter(lower, ["stop loss", "stop-loss", "sl"])
    ?? findPercentBefore(lower, "stop loss")
    ?? findPercentBefore(lower, "sl");
  const stopLossAtr = findAtrAfter(lower, ["stop loss", "stop-loss", "sl", "stop"])
    ?? findAtrBefore(lower, "stop loss")
    ?? findAtrBefore(lower, "stop");
  const takeProfitPct = findPercentAfter(lower, ["take profit", "take-profit", "tp "])
    ?? findPercentBefore(lower, "take profit")
    ?? findPercentBefore(lower, "tp");
  const takeProfitAtr = findAtrAfter(lower, ["take profit", "take-profit", "tp"])
    ?? findAtrBefore(lower, "take profit");
  const takeProfitTargets = parseTakeProfitTargets(lower);

  let holdBars: number | undefined;
  const holdMatch = /\bhold(?:ing)?\s+(?:for\s+)?(\d+(?:\.\d+)?)\s*(days?|d\b|hours?|hrs?|h\b|weeks?|w\b|minutes?|mins?|m\b|seconds?|secs?|s\b|bars?)?/i.exec(lower);
  if (holdMatch) {
    const n = Number(holdMatch[1]);
    if (!(n > 0)) throw new RangeError("Hold duration must be positive.");
    const u = (holdMatch[2] ?? "bars").toLowerCase();
    if (u.startsWith("d")) holdBars = Math.max(1, Math.round((n * 86_400_000) / barMs));
    else if (u.startsWith("h")) holdBars = Math.max(1, Math.round((n * 3_600_000) / barMs));
    else if (u.startsWith("w")) holdBars = Math.max(1, Math.round((n * 7 * 86_400_000) / barMs));
    else if (u.startsWith("m")) holdBars = Math.max(1, Math.round(n * 60_000 / barMs));
    else if (u.startsWith("s")) holdBars = Math.max(1, Math.round(n * 1000 / barMs));
    else holdBars = Math.max(1, Math.round(n));
  }

  const entryOrderType: OrderType | undefined = /limit order|limit entry|maker entry/.test(lower) ? "limit" : undefined;

  let entrySegment = trimmed;
  const exitConditions: PromptCondition[] = [];
  let exitMatchAll = true;
  for (const kw of ["close when ", "exit when ", "flatten when ", "close if ", "exit if ", "stop if ", "stop when "]) {
    const pos = entrySegment.toLowerCase().indexOf(kw);
    if (pos === -1) continue;
    const after = entrySegment.slice(pos + kw.length);
    const [exitClause, ...rest] = after.split(/[,;]/);
    exitMatchAll = !/\bor\b/i.test(exitClause);
    if (!exitMatchAll && /\band\b|&/i.test(exitClause)) throw new RangeError("Use either AND or OR in an exit rule.");
    for (const part of exitClause.split(/\s+(?:and|or)\s+|\s*&\s*/i)) {
      const c = parseConditionFragment(part, columns);
      if (!c) throw new RangeError("Unsupported exit condition " + part);
      exitConditions.push(c);
    }
    entrySegment = `${entrySegment.slice(0, pos).trim()} ${rest.join(",")}`;
  }

  const entryRules: PromptEntryRule[] = [];
  let signalColumn: string | undefined;
  for (const rawSeg of entrySegment.split(/[,;]/)) {
    const seg = rawSeg.trim();
    if (!seg) continue;
    const sLow = seg.toLowerCase();
    if (/scale out|trail|stop loss|take profit|funding|fee|breakeven|^hold\b/.test(sLow) && !/\b(?:when|if|after)\b/.test(sLow)) {
      continue;
    }
    const side = inferSide(seg);
    const bodyMatch = /\b(?:when|if|after)\s+(.+)$/i.exec(seg);
    const body = bodyMatch ? bodyMatch[1] : seg;
    const matchAll = !(/\bor\b/i.test(body) && !/\band\b/i.test(body));
    if (/\bor\b/i.test(body) && /\band\b|&/i.test(body)) throw new RangeError("Use either AND or OR in an entry rule.");
    const parts = matchAll ? body.split(/\s+and\s+|\s*&\s*/i) : body.split(/\s+or\s+/i);
    const conditions: PromptCondition[] = [];
    for (const part of parts) {
      const c = parseConditionFragment(part, columns);
      if (c) conditions.push(c);
      else if (/[<>=]|\b(?:above|below|cross(?:es)?|greater|less|over|under)\b/i.test(part)
          || (bodyMatch && !/^\s*(?:hold(?:ing)?|trail|size|scale out|stop loss|take profit|move stop)\b/i.test(part))) {
        throw new RangeError("Unsupported entry condition " + part);
      }
    }
    if (conditions.length > 0) entryRules.push({ side, matchAll, conditions });
  }

  if (entryRules.length === 0) {
    for (const cand of ["signal", "sig", "side", "direction", "action"]) {
      const col = matchColumn(cand, columns);
      if (col && (lower.includes(col.toLowerCase()) || lower.includes("signal"))) {
        signalColumn = col;
        break;
      }
    }
  }

  if (signalColumn && exitConditions.length) throw new RangeError("Use an entry rule with explicit exit conditions.");
  if (entryRules.length === 0 && !signalColumn) {
    const feats = columns.slice(5);
    throw new RangeError(
      `Could not compile an entry rule from prompt. Available dataframe columns: [${columns.join(", ")}]. Example: "Long 5x when ${feats[0] ?? "close"} > 1.0" or "Buy after a 5% drop and hold 3 days".`,
    );
  }

  const derivedSet = new Set<string>();
  for (const c of [...entryRules.flatMap(r => r.conditions), ...exitConditions]) {
    if (c.observable.startsWith("__")) derivedSet.add(c.observable);
    if (c.rhsObservable?.startsWith("__")) derivedSet.add(c.rhsObservable);
  }

  const parts: string[] = [];
  if (signalColumn) {
    parts.push(`Trades ${signalColumn} signals`);
  } else {
    for (const r of entryRules) {
      const expr = r.conditions.map(c => `${formatObservable(c.observable)} ${c.operator} ${c.rhsObservable ? formatObservable(c.rhsObservable) : c.threshold}`).join(r.matchAll ? " and " : " or ");
      parts.push(`${r.side === "long" ? "Long" : "Short"} when ${expr}`);
    }
  }
  if (leverage !== undefined) parts.push(`at ${leverage}x leverage`);
  if (takeProfitTargets.length > 0) parts.push(`with ${takeProfitTargets.length} partial TP targets`);
  if (trailingStopPct !== undefined) parts.push(`and ${trailingStopPct}% trailing stop`);
  else if (holdBars !== undefined) parts.push(`holding ${holdBars} bars`);

  return {
    prompt: prompt.trim(),
    summary: parts.join(", "),
    entryRules,
    exitConditions,
    exitMatchAll,
    signalColumn,
    leverage,
    leverageColumn,
    sizePct,
    sizeUsd,
    feeBps,
    makerFeeBps,
    takerFeeBps,
    slippageBps,
    fundingRateBps,
    fundingRateColumn,
    fundingIntervalHours,
    stopLossPct,
    stopLossAtr,
    takeProfitPct,
    takeProfitAtr,
    trailingStopPct,
    trailingStopAtr,
    breakevenTriggerPct,
    takeProfitTargets,
    holdBars,
    entryOrderType,
    derivedColumns: Array.from(derivedSet),
  };
}

function computeDerivedSeries(bars: ReadonlyArray<DataframeBar>, names: string[]): Map<string, Array<number | null>> {
  const n = bars.length;
  const out = new Map<string, Array<number | null>>();
  for (const name of names) {
    const arr: Array<number | null> = new Array(n).fill(null);
    if (name.startsWith("__ret_")) {
      const w = Math.max(1, Number(name.slice(6)) || 1);
      for (let i = w; i < n; i++) {
        const prev = bars[i - w].close;
        if (prev > 0) arr[i] = ((bars[i].close - prev) / prev) * 100;
      }
    } else if (name.startsWith("__sma_")) {
      const w = Math.max(1, Number(name.slice(6)) || 20);
      let sum = 0;
      for (let i = 0; i < n; i++) {
        sum += bars[i].close;
        if (i >= w) sum -= bars[i - w].close;
        if (i + 1 >= w) arr[i] = sum / w;
      }
    } else if (name.startsWith("__ema_")) {
      const w = Math.max(1, Number(name.slice(6)) || 20);
      const k = 2 / (w + 1);
      let ema = bars[0].close;
      for (let i = 0; i < n; i++) {
        ema = i === 0 ? bars[0].close : bars[i].close * k + ema * (1 - k);
        if (i + 1 >= w) arr[i] = ema;
      }
    } else if (name.startsWith("__rsi_")) {
      const w = Math.max(1, Number(name.slice(6)) || 14);
      if (n > w) {
        let g = 0, l = 0;
        for (let i = 1; i <= w; i++) {
          const d = bars[i].close - bars[i - 1].close;
          if (d >= 0) g += d; else l += -d;
        }
        let ag = g / w, al = l / w;
        arr[w] = al <= 1e-12 ? 100 : 100 - 100 / (1 + ag / al);
        for (let i = w + 1; i < n; i++) {
          const d = bars[i].close - bars[i - 1].close;
          ag = (ag * (w - 1) + Math.max(0, d)) / w;
          al = (al * (w - 1) + Math.max(0, -d)) / w;
          arr[i] = al <= 1e-12 ? 100 : 100 - 100 / (1 + ag / al);
        }
      }
    } else if (name.startsWith("__zscore_") || name.startsWith("__vol_z_")) {
      const isVol = name.startsWith("__vol_z_");
      const w = Math.max(2, Number(name.slice(isVol ? 8 : 9)) || 20);
      for (let i = w - 1; i < n; i++) {
        let sum = 0;
        for (let j = i + 1 - w; j <= i; j++) sum += isVol ? bars[j].volume : bars[j].close;
        const mean = sum / w;
        let sq = 0;
        for (let j = i + 1 - w; j <= i; j++) {
          const v = (isVol ? bars[j].volume : bars[j].close) - mean;
          sq += v * v;
        }
        const sd = Math.sqrt(sq / w);
        if (sd > 1e-12) arr[i] = ((isVol ? bars[i].volume : bars[i].close) - mean) / sd;
      }
    }
    out.set(name, arr);
  }
  return out;
}

function readObs(bar: DataframeBar, idx: number, obs: string, derived: Map<string, Array<number | null>>): number | null {
  const s = derived.get(obs);
  if (s) return s[idx] ?? null;
  if (obs === "open" || obs === "high" || obs === "low" || obs === "close" || obs === "volume") return bar[obs];
  const raw = bar.features[obs];
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim() !== "") {
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function evalCond(c: PromptCondition, bar: DataframeBar, ctx: StrategyContext, derived: Map<string, Array<number | null>>): boolean {
  const cur = readObs(bar, ctx.index, c.observable, derived);
  if (cur === null) return false;
  const prev = ctx.prevBar ? readObs(ctx.prevBar, ctx.index - 1, c.observable, derived) : null;
  const rhs = c.rhsObservable ? readObs(bar, ctx.index, c.rhsObservable, derived) : (c.threshold ?? null);
  if (rhs === null) return false;
  const rhsPrev = c.rhsObservable
    ? (ctx.prevBar ? readObs(ctx.prevBar, ctx.index - 1, c.rhsObservable, derived) : null)
    : (c.threshold ?? null);
  switch (c.operator) {
    case ">": return cur > rhs;
    case ">=": return cur >= rhs;
    case "<": return cur < rhs;
    case "<=": return cur <= rhs;
    case "cross_above": return prev !== null && rhsPrev !== null && prev <= rhsPrev && cur > rhs;
    case "cross_below": return prev !== null && rhsPrev !== null && prev >= rhsPrev && cur < rhs;
  }
}

export function applyCompiledPromptToOptions(
  options: DataframeBacktestOptions,
  bars: ReadonlyArray<DataframeBar>,
  plan: CompiledPromptPlan,
): DataframeBacktestOptions {
  const merged: DataframeBacktestOptions = {
    ...options,
    prompt: undefined,
    leverage: options.leverage ?? plan.leverage,
    leverageColumn: options.leverageColumn ?? (options.leverage === undefined ? plan.leverageColumn : undefined),
    sizePct: options.sizePct ?? plan.sizePct,
    sizeUsd: options.sizeUsd ?? (options.sizePct === undefined ? plan.sizeUsd : undefined),
    makerFeeBps: options.makerFeeBps ?? plan.makerFeeBps,
    takerFeeBps: options.takerFeeBps ?? plan.takerFeeBps,
    feeBps: options.feeBps ?? plan.feeBps,
    slippageBps: options.slippageBps ?? plan.slippageBps,
    fundingRateBps: options.fundingRateBps ?? plan.fundingRateBps,
    fundingRateColumn: options.fundingRateColumn ?? (options.fundingRateBps === undefined ? plan.fundingRateColumn : undefined),
    fundingIntervalHours: options.fundingIntervalHours ?? plan.fundingIntervalHours,
    stopLossPct: options.stopLossPct ?? plan.stopLossPct,
    stopLossAtr: options.stopLossAtr ?? plan.stopLossAtr,
    takeProfitPct: options.takeProfitPct ?? plan.takeProfitPct,
    takeProfitAtr: options.takeProfitAtr ?? plan.takeProfitAtr,
    trailingStopPct: options.trailingStopPct ?? plan.trailingStopPct,
    trailingStopAtr: options.trailingStopAtr ?? plan.trailingStopAtr,
    breakevenTriggerPct: options.breakevenTriggerPct ?? plan.breakevenTriggerPct,
    takeProfitTargets: options.takeProfitTargets ?? (plan.takeProfitTargets.length > 0 ? plan.takeProfitTargets : undefined),
    holdBars: options.holdBars ?? plan.holdBars,
  };
  if (plan.entryRules.length === 0 && plan.signalColumn) {
    merged.signalColumn = plan.signalColumn;
    if (plan.entryOrderType === "limit") merged.entryFeeTier ??= "maker";
  } else {
    const derived = computeDerivedSeries(bars, plan.derivedColumns);
    const fn: DataframeStrategyFn = (bar, ctx) => {
      if (ctx.position && plan.exitConditions.length > 0) {
        const hit = (c: PromptCondition) => evalCond(c, bar, ctx, derived);
        if (plan.exitMatchAll === false ? plan.exitConditions.some(hit) : plan.exitConditions.every(hit)) {
          return { side: "close", reason: "Prompt exit condition" };
        }
      }
      for (const r of plan.entryRules) {
        const hit = r.matchAll
          ? r.conditions.every(c => evalCond(c, bar, ctx, derived))
          : r.conditions.some(c => evalCond(c, bar, ctx, derived));
        if (hit) {
          const order: SignalOrder = { side: r.side, reason: plan.summary };
          if (plan.entryOrderType) order.orderType = plan.entryOrderType;
          return order;
        }
      }
      return null;
    };
    merged.strategy = fn;
  }
  return merged;
}
