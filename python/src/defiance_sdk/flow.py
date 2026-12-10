"""Defiance AI Studio FlowGraph catalog, builder, and validator."""
from __future__ import annotations

import copy
from dataclasses import dataclass
from typing import Any, Literal

FlowFamily = Literal["data", "model", "indicator", "condition", "risk", "action"]
FlowInterval = Literal["trade", "1s", "1m", "5m", "15m", "1h", "4h", "1d", "1w"]
FlowExchange = Literal["binance_spot", "binance_futures", "hyperliquid", "lighter", "okx", "coinbase"]
FlowVenue = Literal["auto", "defiance", "hyperliquid", "lighter", "polymarket", "solana"]
FlowFillModel = Literal["auto", "l2_fifo", "l2_partial", "trade_print"]


@dataclass(frozen=True, slots=True)
class FlowCatalogDescriptor:
    type: str
    family: FlowFamily
    title: str
    subtitle: str


FLOW_CATALOG_NODES: tuple[FlowCatalogDescriptor, ...] = (
    FlowCatalogDescriptor("data-eth-candles", "data", "ETH Candles", "Binance ETH-USDT spot OHLCV"),
    FlowCatalogDescriptor("data-btc-candles", "data", "BTC Candles", "Binance BTC-USDT 6y OHLCV"),
    FlowCatalogDescriptor("data-sol-candles", "data", "SOL Candles", "Binance SOL-USDT spot OHLCV"),
    FlowCatalogDescriptor("data-market-candles", "data", "Market Candles", "General Studio candle asset OHLCV"),
    FlowCatalogDescriptor("data-btc-cvd", "data", "BTC Futures CVD + OI", "Orderflow delta & open interest"),
    FlowCatalogDescriptor("data-btc-book", "data", "BTC L2 Order Book", "Top-20 depth, spread & L5 OFI"),
    FlowCatalogDescriptor("data-eth-funding", "data", "Perp Funding Rate", "Historic perpetual funding & carry"),
    FlowCatalogDescriptor("data-flow-feed", "data", "Flows", "Stablecoin mints, exchange net flows, Coinbase spot flow, OI & liquidations"),
    FlowCatalogDescriptor("data-macro-us10y", "data", "US10Y Yield Close", "16:00 ET Treasury close -> next UTC"),
    FlowCatalogDescriptor("data-polymarket", "data", "Polymarket CLOB", "Live Gamma + CLOB binary YES/NO tape & 2-sided MM"),
    FlowCatalogDescriptor("data-defiance-mindshare", "data", "Defiance Mindshare", "818-account CT, Tech/AI & PM attention share"),
    FlowCatalogDescriptor("data-custom-series", "data", "Custom Series", "Derived ratios, spreads & custom indexes"),
    FlowCatalogDescriptor("data-x-posts", "data", "CT Social Data", "Collected X texts, viral velocity, sentiment & ticker calls"),
    FlowCatalogDescriptor("data-memecoin-callouts", "data", "Memecoin Callouts", "Copy or fade Fomo, Pump.fun wallets & X callers"),
    FlowCatalogDescriptor("data-google-trends", "data", "Google Trends", "Topic search interest (0-100) & breakout spikes"),
    FlowCatalogDescriptor("data-solana-launches", "data", "Solana Launches", "14d Solana launchpad universe with bundle/dev/insider telemetry"),
    FlowCatalogDescriptor("data-meteora-dlmm", "data", "Meteora LP Pools", "DLMM and DAMM v2 pool prices, LP fees and liquidity"),
    FlowCatalogDescriptor("data-merge", "data", "Merge Data", "Causally join candles, funding & alt streams"),
    FlowCatalogDescriptor("model-as-quoter", "model", "Quoting & MM Model", "Avellaneda-Stoikov, GLFT, FV2 Microprice, Toxicity-Guarded"),
    FlowCatalogDescriptor("model-regression", "model", "Statistical & Quant ML", "Ridge, OLS, Logistic, EMOS, Kalman, GARCH, Hawkes, OU, Kelly"),
    FlowCatalogDescriptor("model-ai-custom", "model", "AI & Custom Formula Model", "AI Prompt Scorer, Custom Formula, Calibrator, Regime Classifier"),
    FlowCatalogDescriptor("strat-signal", "indicator", "Strategy", "Dynamic rule combining merged feeds & position state"),
    FlowCatalogDescriptor("ind-sma", "indicator", "Moving Average (SMA)", "Rolling close mean window"),
    FlowCatalogDescriptor("ind-return", "indicator", "Daily Return / Dip", "Close-to-close % move"),
    FlowCatalogDescriptor("ind-cvd-delta", "indicator", "CVD Flow Delta", "Net aggressive buy - sell volume"),
    FlowCatalogDescriptor("ind-book-imb", "indicator", "L5 Book Imbalance", "Top-5 bid/ask size ratio & spread"),
    FlowCatalogDescriptor("cond-threshold", "condition", "Threshold Trigger", "Fires YES branch when rule holds"),
    FlowCatalogDescriptor("cond-flat", "condition", "While Flat", "Only enter with zero open position"),
    FlowCatalogDescriptor("cond-cooldown", "condition", "Cooldown", "Minimum wait between fills"),
    FlowCatalogDescriptor("cond-branch", "condition", "Long / Short Router", "Splits bullish & bearish signals into Long/Short legs"),
    FlowCatalogDescriptor("cond-all", "condition", "AND / OR Gate", "Combine 2+ Strategy blocks with AND or OR"),
    FlowCatalogDescriptor("cond-filter", "condition", "Return Filter", "Require an additional price move before entering"),
    FlowCatalogDescriptor("risk-size", "risk", "Order Size & Cap", "Fixed USD notional & daily stop"),
    FlowCatalogDescriptor("risk-guard", "risk", "Risk & Sizing Guard", "% size, TP/SL, max inventory & daily loss stop"),
    FlowCatalogDescriptor("risk-hold", "risk", "Hold & Exit Timer", "Close cleanly after fixed window"),
    FlowCatalogDescriptor("risk-stale", "risk", "Stale-Feed Cutoff", "Blocks trading if quote ages out"),
    FlowCatalogDescriptor("act-buy", "action", "Order", "Market or Limit order; wire two or side=both for 2-sided MM"),
    FlowCatalogDescriptor("act-maker", "action", "Maker Quote (± bps)", "Two-sided resting limit book quotes"),
    FlowCatalogDescriptor("act-exit", "action", "Exit / Reduce-Only", "Flatten position cleanly on signal"),
)

CUSTOM_MODEL_FORMULA_VARS: tuple[str, ...] = (
    "ret", "ret1", "ret3", "ret5", "ret10",
    "mom", "vol", "vol_z", "flow", "imb",
    "rsi", "z", "bb_z", "vwap_z", "ema_gap",
    "range_pos", "wick_skew", "mid",
)

CUSTOM_MODEL_ALLOWED_FUNCTIONS: tuple[str, ...] = (
    "abs", "min", "max", "tanh", "sigmoid", "clamp", "sqrt", "log", "exp", "sign",
)


def validate_flow_graph(graph: dict[str, Any], *, check_node_types: bool = False) -> list[str]:
    """Validate basic structural invariants of a Defiance Studio FlowGraph dict.

    ``check_node_types`` also reports node types missing from FLOW_CATALOG_NODES. It is off by default: Studio may
    know newer types than this SDK, so an unknown type is worth a look, not proof that Studio will refuse it.
    """
    errors: list[str] = []
    known = {d.type for d in FLOW_CATALOG_NODES} if check_node_types else None
    if not str(graph.get("id", "")).strip():
        errors.append("graph.id is required")
    if not str(graph.get("name", "")).strip():
        errors.append("graph.name is required")
    nodes = graph.get("nodes")
    if not isinstance(nodes, list) or len(nodes) == 0:
        errors.append("graph.nodes must contain at least one node")
        nodes = []
    edges = graph.get("edges")
    if not isinstance(edges, list):
        errors.append("graph.edges must be a list")
        edges = []

    node_ids: set[str] = set()
    for node in nodes:
        if not isinstance(node, dict):
            errors.append("every node must be a dict")
            continue
        nid = str(node.get("id", "")).strip()
        if not nid:
            errors.append("every node requires a non-empty id")
        elif nid in node_ids:
            errors.append(f"duplicate node id: {nid}")
        else:
            node_ids.add(nid)
        ntype = str(node.get("type", "")).strip()
        if not ntype:
            errors.append(f"node {nid or '<unnamed>'} requires a type")
        elif known is not None and ntype not in known:
            errors.append(f"node {nid or '<unnamed>'} has a type not in the flow catalog: {ntype}")

    for edge in edges:
        if not isinstance(edge, dict):
            errors.append("every edge must be a dict")
            continue
        eid = str(edge.get("id", "<unnamed>"))
        src = str(edge.get("from", ""))
        dst = str(edge.get("to", ""))
        if src not in node_ids:
            errors.append(f"edge {eid} references unknown source node {src}")
        if dst not in node_ids:
            errors.append(f"edge {eid} references unknown target node {dst}")
        if src and src == dst:
            errors.append(f"edge {eid} cannot form a self-loop on {src}")
    return errors


def without_template_id(graph: dict[str, Any]) -> dict[str, Any]:
    """A deep copy without ``templateId``.

    While it is set, Studio may answer a backtest of some published templates with the template's stored report and
    ignore every change to the graph; without it, Studio replays the graph as written.
    """
    out = copy.deepcopy(graph)
    out.pop("templateId", None)
    return out


def is_stored_template_report(flow: dict[str, Any], report: dict[str, Any] | None) -> bool:
    """True when a report is the flow's template's stored report (engine ``<templateId>`` or ``<templateId>-v…``)."""
    template_id = str(flow.get("templateId") or "").strip()
    engine = (report or {}).get("engine_version")
    return bool(template_id) and isinstance(engine, str) and (engine == template_id or engine.startswith(f"{template_id}-v"))


class FlowBuilder:
    """Fluent builder for Defiance AI Studio FlowGraph JSON payloads."""

    def __init__(self, graph_id: str, name: str, version: int = 1) -> None:
        self._id = graph_id
        self._name = name
        self._version = version
        self._research_study: Literal["parameters"] | None = None
        self._home_market: str | None = None
        self._markets: list[dict[str, Any]] = []
        self._references: list[dict[str, Any]] = []
        self._nodes: list[dict[str, Any]] = []
        self._edges: list[dict[str, Any]] = []

    def research_study(self, kind: Literal["parameters"] = "parameters") -> FlowBuilder:
        self._research_study = kind
        return self

    def market(self, asset: str, *, can_trade: bool = True) -> FlowBuilder:
        upper = asset.strip().upper()
        if self._home_market is None:
            self._home_market = upper
        self._markets.append({"asset": upper, "canTrade": can_trade})
        return self

    def reference(self, ref_id: str, kind: Literal["attention", "views"], name: str) -> FlowBuilder:
        self._references.append({"id": ref_id, "kind": kind, "name": name})
        return self

    def node(
        self,
        node_id: str,
        node_type: str,
        params: dict[str, str | int | float],
        *,
        x: int | None = None,
        y: int | None = None,
        title: str | None = None,
    ) -> FlowBuilder:
        idx = len(self._nodes)
        entry: dict[str, Any] = {
            "id": node_id,
            "type": node_type,
            "x": x if x is not None else 24 + idx * 420,
            "y": y if y is not None else 108,
            "params": copy.deepcopy(dict(params)),
        }
        if title:
            entry["title"] = title
        self._nodes.append(entry)
        return self

    def connect(
        self,
        from_node: str,
        to_node: str,
        *,
        edge_id: str | None = None,
        from_port: str = "out",
        to_port: str = "in",
        label: str | None = None,
    ) -> FlowBuilder:
        entry: dict[str, Any] = {
            "id": edge_id or f"e-{len(self._edges) + 1}",
            "from": from_node,
            "fromPort": from_port,
            "to": to_node,
            "toPort": to_port,
        }
        if label:
            entry["label"] = label
        self._edges.append(entry)
        return self

    def build(self) -> dict[str, Any]:
        graph: dict[str, Any] = {
            "id": self._id,
            "name": self._name,
            "version": self._version,
            "nodes": copy.deepcopy(self._nodes),
            "edges": copy.deepcopy(self._edges),
        }
        if self._research_study is not None:
            graph["researchStudy"] = self._research_study
        if self._home_market is not None:
            graph["homeMarket"] = self._home_market
        if self._markets:
            graph["markets"] = copy.deepcopy(self._markets)
        if self._references:
            graph["references"] = copy.deepcopy(self._references)
        errors = validate_flow_graph(graph)
        if errors:
            raise ValueError(f"Invalid FlowGraph: {'; '.join(errors)}")
        return graph
