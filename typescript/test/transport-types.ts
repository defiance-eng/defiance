import { DefianceClient, backtestDataframe, parseDataframe, streamStudioChat } from "../dist/index.js";
const client = new DefianceClient();
interface CustomCandle { ts: number; close: number; sig: number; }
interface CustomColumns { ts: number[]; close: number[]; sig: number[]; }
function checkDataframeTypes(rows: CustomCandle[], columns: CustomColumns) {
  for (const input of [rows, columns, parseDataframe(rows)]) {
    backtestDataframe(input, { pair: "ETH-PERP", signalColumn: "sig" });
  }
  const res = backtestDataframe(
    [{ ts: 1700000000000, open: 100, high: 105, low: 98, close: 104, lev: 10, fr: 0.0001, oracle: 100 },
     { ts: 1700003600000, open: 104, high: 105, low: 102, close: 103, lev: 2, fr: 0.0001, oracle: 104 }],
    {
      pair: "BTC-PERP",
      leverage: 10,
      leverageColumn: "lev",
      makerFeeBps: 2,
      takerFeeBps: 4,
      fundingRateColumn: "fr",
      fundingPriceColumn: "oracle",
      fundingIntervalHours: 8,
      trailingStopPct: 2.5,
      breakevenTriggerPct: 3,
      takeProfitTargets: [{ profitPct: 3, closePct: 30, ofInitial: true, moveStopToBreakeven: true }],
      strategy: (_bar, ctx) => {
        const _atr: number | null = ctx.atr;
        void _atr;
        if (!ctx.position) return { side: "long", orderType: "limit", leverage: 12 };
        if (ctx.priceMovePct > 3) return { side: "reduce", pct: 30, reason: "TP1 hit" };
        return { side: "update", stopLossPrice: ctx.position.entryPrice };
      },
    },
  );
  const _winRate: number | null = res.stats.winRate;
  const _winRatePct: number | null = res.stats.winRatePct;
  const _positionRate: number | null = res.stats.positionWinRatePct;
  const _foldRate: number | null = res.walkForwardFolds[0].winRate;
  void _positionRate; void _foldRate;
  const _funding: number = res.stats.totalFundingUsd;
  const _liqs: number = res.stats.liquidations;
  void _winRate; void _winRatePct; void _funding; void _liqs;
}
void checkDataframeTypes;
async function check() {
  const comparisons = ["lt", "gt", "cross_up", "cross_down", "lte", "gte", "both"] as const;
  for (const comparator of comparisons) {
    const monitor = await client.studio.request("GET", "/api/dee/live-monitor/", {
      query: { asset: "BTC", interval: "4h", indicator: "sma_dist", window: 60, comparator, threshold: 0 },
    });
    const supported: (typeof comparisons)[number] = monitor.signal.comparator;
    const echoed: typeof monitor.signal.comparator = comparator;
    void supported; void echoed;
  }
  // @ts-expect-error Studio expects one of the documented comparisons.
  await client.studio.request("GET", "/api/dee/live-monitor/", { query: { comparator: "less_than" } });
  const page = await client.markets.list({ limit: 2 });
  page.items;
  const rows = await client.studio.flowMarkets();
  rows[0].asset;
  const refs = await client.studio.flowMarkets({ kind: "attention" });
  refs.next;
  const registry = await client.studio.pmRegistry({ category: "crypto", venue: "kalshi", limit: 10 });
  registry.pairs;
  const draft = await client.strategies.createDraft("Buy SOL dips");
  draft.strategy;
  const html: string = await client.strategies.reportHtml("strat-1-v1");
  void html;
  const testedList = await client.strategies.listTested(0);
  testedList.next;
  await client.studio.request("GET", "/api/dee/alt-feed/", { query: { kind: "flows", feed: "exchange_flows", scope: "btc" } });
  const run = await client.studio.backtest({ id: crypto.randomUUID(), prompt: "Backtest BTC" });
  run.result?.report?.data_hash;
  run.result?.report?.dlmm_metrics;
  await client.studio.request("POST", "/api/dee/strategies/", { body: {
    action: "close_position", venue: "hyperliquid", instrument: "BTC", side: "long", notionalUsd: 25,
  } });
  // @ts-expect-error A Hyperliquid sweep requires its amount in USDC base units.
  await client.studio.request("POST", "/api/dee/strategies/", { body: { action: "sweep_agent_funds", venue: "hyperliquid" } });
  for await (const part of streamStudioChat({ client, prompt: "Review my flow", threadId: "thread-1" })) {
    if (part.kind === "json" && part.poll) {
      const job = await part.poll(AbortSignal.timeout(1000));
      job.result?.proposal?.graph;
      job.result?.proposal?.verdict;
    }
  }
  // @ts-expect-error Restrict calls to the paths in the public specification.
  await client.core.request("GET", "/v1/provider/quotes");
  // @ts-expect-error Selecting an item requires the id.
  await client.core.request("GET", "/v1/markets/{id}");
  // @ts-expect-error No POST operation exists on the market directory.
  await client.core.request("POST", "/v1/markets");
  // @ts-expect-error A Studio research prompt is required.
  await client.studio.request("POST", "/api/dee/studio-chat/", { body: {} });
  // @ts-expect-error Polling Studio chat requires its opaque jobId.
  await client.studio.request("GET", "/api/dee/studio-chat/");
  // @ts-expect-error A boolean is not a market page size.
  await client.markets.list({ limit: false });
}
void check;

// liveActionBody keeps the action's own type, so its result can be sent as a strategy action.
import { liveActionBody } from "../src/index.js";
const cancel = liveActionBody({ action: "cancel_live", venue: "lighter", instrument: "ETH", orderId: "7" });
const cancelVenue: "hyperliquid" | "lighter" | "polymarket" = cancel.venue;
void cancelVenue;
