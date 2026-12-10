export type FlowFamily = 'data' | 'model' | 'indicator' | 'condition' | 'risk' | 'action';

export type FlowInterval = 'trade' | '1s' | '1m' | '5m' | '15m' | '1h' | '4h' | '1d' | '1w';
export type FlowExchange = 'binance_spot' | 'binance_futures' | 'hyperliquid' | 'lighter' | 'okx' | 'coinbase';
export type FlowVenue = 'auto' | 'defiance' | 'hyperliquid' | 'lighter' | 'polymarket' | 'solana';
export type FlowFillModel = 'auto' | 'l2_fifo' | 'l2_partial' | 'trade_print';

export interface FlowNode {
  id: string;
  type: string;
  title?: string;
  x: number;
  y: number;
  params: Record<string, string | number>;
}

export interface FlowEdge {
  id: string;
  from: string;
  fromPort: string;
  to: string;
  toPort: string;
  label?: string;
}

export interface FlowMarketRole {
  asset: string;
  canTrade: boolean;
}

export interface FlowReference {
  id: string;
  kind: 'attention' | 'views';
  name: string;
}

export interface FlowGraph {
  id: string;
  researchStudy?: 'parameters';
  name: string;
  version: number;
  templateId?: string;
  homeMarket?: string;
  markets?: FlowMarketRole[];
  references?: FlowReference[];
  nodes: FlowNode[];
  edges: FlowEdge[];
}

export interface FlowCatalogDescriptor {
  readonly type: string;
  readonly family: FlowFamily;
  readonly title: string;
  readonly subtitle: string;
}

/** All 39 catalog node types supported by Defiance AI Studio FlowGraph execution. */
export const FLOW_CATALOG_NODES: readonly FlowCatalogDescriptor[] = [
  { type: 'data-eth-candles', family: 'data', title: 'ETH Candles', subtitle: 'Binance ETH-USDT spot OHLCV' },
  { type: 'data-btc-candles', family: 'data', title: 'BTC Candles', subtitle: 'Binance BTC-USDT 6y OHLCV' },
  { type: 'data-sol-candles', family: 'data', title: 'SOL Candles', subtitle: 'Binance SOL-USDT spot OHLCV' },
  { type: 'data-market-candles', family: 'data', title: 'Market Candles', subtitle: 'General Studio candle asset OHLCV' },
  { type: 'data-btc-cvd', family: 'data', title: 'BTC Futures CVD + OI', subtitle: 'Orderflow delta & open interest' },
  { type: 'data-btc-book', family: 'data', title: 'BTC L2 Order Book', subtitle: 'Top-20 depth, spread & L5 OFI' },
  { type: 'data-eth-funding', family: 'data', title: 'Perp Funding Rate', subtitle: 'Historic perpetual funding & carry' },
  { type: 'data-flow-feed', family: 'data', title: 'Flows', subtitle: 'Stablecoin mints, exchange net flows, Coinbase spot flow, OI & liquidations' },
  { type: 'data-macro-us10y', family: 'data', title: 'US10Y Yield Close', subtitle: '16:00 ET Treasury close -> next UTC' },
  { type: 'data-polymarket', family: 'data', title: 'Polymarket CLOB', subtitle: 'Live Gamma + CLOB binary YES/NO tape & 2-sided MM' },
  { type: 'data-defiance-mindshare', family: 'data', title: 'Defiance Mindshare', subtitle: '818-account CT, Tech/AI & PM attention share' },
  { type: 'data-custom-series', family: 'data', title: 'Custom Series', subtitle: 'Derived ratios, spreads & custom indexes' },
  { type: 'data-x-posts', family: 'data', title: 'CT Social Data', subtitle: 'Collected X texts, viral velocity, sentiment & ticker calls' },
  { type: 'data-memecoin-callouts', family: 'data', title: 'Memecoin Callouts', subtitle: 'Copy or fade Fomo, Pump.fun wallets & X callers' },
  { type: 'data-google-trends', family: 'data', title: 'Google Trends', subtitle: 'Topic search interest (0-100) & breakout spikes' },
  { type: 'data-solana-launches', family: 'data', title: 'Solana Launches', subtitle: '14d Solana launchpad universe with bundle/dev/insider telemetry' },
  { type: 'data-meteora-dlmm', family: 'data', title: 'Meteora LP Pools', subtitle: 'DLMM and DAMM v2 pool prices, LP fees and liquidity' },
  { type: 'data-merge', family: 'data', title: 'Merge Data', subtitle: 'Causally join candles, funding & alt streams' },
  { type: 'model-as-quoter', family: 'model', title: 'Quoting & MM Model', subtitle: 'Avellaneda-Stoikov, GLFT, FV2 Microprice, Toxicity-Guarded' },
  { type: 'model-regression', family: 'model', title: 'Statistical & Quant ML', subtitle: 'Ridge, OLS, Logistic, EMOS, Kalman, GARCH, Hawkes, OU, Kelly' },
  { type: 'model-ai-custom', family: 'model', title: 'AI & Custom Formula Model', subtitle: 'AI Prompt Scorer, Custom Formula, Calibrator, Regime Classifier' },
  { type: 'strat-signal', family: 'indicator', title: 'Strategy', subtitle: 'Dynamic rule combining merged feeds & position state' },
  { type: 'ind-sma', family: 'indicator', title: 'Moving Average (SMA)', subtitle: 'Rolling close mean window' },
  { type: 'ind-return', family: 'indicator', title: 'Daily Return / Dip', subtitle: 'Close-to-close % move' },
  { type: 'ind-cvd-delta', family: 'indicator', title: 'CVD Flow Delta', subtitle: 'Net aggressive buy - sell volume' },
  { type: 'ind-book-imb', family: 'indicator', title: 'L5 Book Imbalance', subtitle: 'Top-5 bid/ask size ratio & spread' },
  { type: 'cond-threshold', family: 'condition', title: 'Threshold Trigger', subtitle: 'Fires YES branch when rule holds' },
  { type: 'cond-flat', family: 'condition', title: 'While Flat', subtitle: 'Only enter with zero open position' },
  { type: 'cond-cooldown', family: 'condition', title: 'Cooldown', subtitle: 'Minimum wait between fills' },
  { type: 'cond-branch', family: 'condition', title: 'Long / Short Router', subtitle: 'Splits bullish & bearish signals into Long/Short legs' },
  { type: 'cond-all', family: 'condition', title: 'AND / OR Gate', subtitle: 'Combine 2+ Strategy blocks with AND or OR' },
  { type: 'cond-filter', family: 'condition', title: 'Return Filter', subtitle: 'Require an additional price move before entering' },
  { type: 'risk-size', family: 'risk', title: 'Order Size & Cap', subtitle: 'Fixed USD notional & daily stop' },
  { type: 'risk-guard', family: 'risk', title: 'Risk & Sizing Guard', subtitle: '% size, TP/SL, max inventory & daily loss stop' },
  { type: 'risk-hold', family: 'risk', title: 'Hold & Exit Timer', subtitle: 'Close cleanly after fixed window' },
  { type: 'risk-stale', family: 'risk', title: 'Stale-Feed Cutoff', subtitle: 'Blocks trading if quote ages out' },
  { type: 'act-buy', family: 'action', title: 'Order', subtitle: 'Market or Limit order; wire two or side=both for 2-sided MM' },
  { type: 'act-maker', family: 'action', title: 'Maker Quote (± bps)', subtitle: 'Two-sided resting limit book quotes' },
  { type: 'act-exit', family: 'action', title: 'Exit / Reduce-Only', subtitle: 'Flatten position cleanly on signal' },
] as const;

export const CUSTOM_MODEL_FORMULA_VARS = [
  'ret', 'ret1', 'ret3', 'ret5', 'ret10',
  'mom', 'vol', 'vol_z', 'flow', 'imb',
  'rsi', 'z', 'bb_z', 'vwap_z', 'ema_gap',
  'range_pos', 'wick_skew', 'mid',
] as const;

export const CUSTOM_MODEL_ALLOWED_FUNCTIONS = [
  'abs', 'min', 'max', 'tanh', 'sigmoid', 'clamp', 'sqrt', 'log', 'exp', 'sign',
] as const;

/** Ergonomic builder for Defiance AI Studio FlowGraphs. */
export class FlowBuilder {
  private readonly id: string;
  private readonly name: string;
  private readonly version: number;
  private researchStudyKind?: 'parameters';
  private homeMarket?: string;
  private readonly markets: FlowMarketRole[] = [];
  private readonly references: FlowReference[] = [];
  private readonly nodes: FlowNode[] = [];
  private readonly edges: FlowEdge[] = [];

  constructor(id: string, name: string, version = 1) {
    this.id = id;
    this.name = name;
    this.version = version;
  }

  researchStudy(kind: 'parameters' = 'parameters'): this {
    this.researchStudyKind = kind;
    return this;
  }

  market(asset: string, canTrade = true): this {
    const upper = asset.trim().toUpperCase();
    if (!this.homeMarket) this.homeMarket = upper;
    this.markets.push({ asset: upper, canTrade });
    return this;
  }

  reference(ref: FlowReference): this {
    this.references.push({ ...ref });
    return this;
  }

  node(
    id: string,
    type: string,
    params: Record<string, string | number>,
    coords?: { x?: number; y?: number; title?: string },
  ): this {
    const idx = this.nodes.length;
    this.nodes.push({
      id,
      type,
      ...(coords?.title ? { title: coords.title } : {}),
      x: coords?.x ?? 24 + idx * 420,
      y: coords?.y ?? 108,
      params: { ...params },
    });
    return this;
  }

  connect(
    from: string,
    to: string,
    options: { id?: string; fromPort?: string; toPort?: string; label?: string } = {},
  ): this {
    this.edges.push({
      id: options.id ?? `e-${this.edges.length + 1}`,
      from,
      fromPort: options.fromPort ?? 'out',
      to,
      toPort: options.toPort ?? 'in',
      ...(options.label ? { label: options.label } : {}),
    });
    return this;
  }

  build(): FlowGraph {
    const graph: FlowGraph = {
      id: this.id,
      ...(this.researchStudyKind ? { researchStudy: this.researchStudyKind } : {}),
      name: this.name,
      version: this.version,
      ...(this.homeMarket ? { homeMarket: this.homeMarket } : {}),
      ...(this.markets.length > 0 ? { markets: this.markets.map(market => ({ ...market })) } : {}),
      ...(this.references.length > 0 ? { references: this.references.map(ref => ({ ...ref })) } : {}),
      nodes: this.nodes.map(node => ({ ...node, params: { ...node.params } })),
      edges: this.edges.map(edge => ({ ...edge })),
    };
    const errors = validateFlowGraph(graph);
    if (errors.length > 0) {
      throw new Error(`Invalid FlowGraph: ${errors.join('; ')}`);
    }
    return graph;
  }
}

export interface ValidateFlowGraphOptions {
  /**
   * Also report node types missing from FLOW_CATALOG_NODES. Off by default: Studio may know newer types than this
   * SDK, so an unknown type is worth a look, not proof that Studio will refuse it.
   */
  checkNodeTypes?: boolean;
}

export function validateFlowGraph(graph: FlowGraph, options: ValidateFlowGraphOptions = {}): string[] {
  const errors: string[] = [];
  const known = options.checkNodeTypes ? new Set(FLOW_CATALOG_NODES.map(node => node.type)) : null;
  if (!graph.id.trim()) errors.push('graph.id is required');
  if (!graph.name.trim()) errors.push('graph.name is required');
  if (!Array.isArray(graph.nodes) || graph.nodes.length === 0) {
    errors.push('graph.nodes must contain at least one node');
  }
  const nodeIds = new Set<string>();
  for (const node of graph.nodes) {
    if (!node.id.trim()) errors.push('every node requires a non-empty id');
    if (nodeIds.has(node.id)) errors.push(`duplicate node id: ${node.id}`);
    nodeIds.add(node.id);
    if (!node.type.trim()) errors.push(`node ${node.id} requires a type`);
    else if (known && !known.has(node.type)) errors.push(`node ${node.id} has a type not in the flow catalog: ${node.type}`);
  }
  for (const edge of graph.edges) {
    if (!nodeIds.has(edge.from)) errors.push(`edge ${edge.id} references unknown source node ${edge.from}`);
    if (!nodeIds.has(edge.to)) errors.push(`edge ${edge.id} references unknown target node ${edge.to}`);
    if (edge.from === edge.to) errors.push(`edge ${edge.id} cannot form a self-loop on ${edge.from}`);
  }
  return errors;
}

/**
 * A copy without `templateId`. While it is set, Studio may answer a backtest of some published templates with the
 * template's stored report and ignore every change to the graph; without it, Studio replays the graph as written.
 */
export function withoutTemplateId<T extends FlowGraph>(graph: T): Omit<T, 'templateId'> {
  const { templateId: _templateId, ...rest } = graph;
  return structuredClone(rest);
}

/**
 * True when a backtest report is the stored report of the flow's template rather than a replay of the flow: the
 * report names the template as its engine (for example "cs-vol-mom-ls-v1"), where a replay names a flow engine.
 */
export function isStoredTemplateReport(flow: Pick<FlowGraph, 'templateId'>, report: { engine_version?: unknown } | null | undefined): boolean {
  const templateId = flow.templateId?.trim();
  const engine = report?.engine_version;
  return Boolean(templateId) && typeof engine === 'string' && (engine === templateId || engine.startsWith(`${templateId}-v`));
}
