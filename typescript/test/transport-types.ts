import { DefianceClient, streamStudioChat } from "../dist/index.js";
const client = new DefianceClient();
async function check() {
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
