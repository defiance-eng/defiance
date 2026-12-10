import assert from "node:assert/strict";
import test from "node:test";
import {
  DefianceApiError, DefianceClient, checkLiveAction, errorAdvice, isStoredTemplateReport, liveActionBody,
  parseUsdcUnits, retryAfterMilliseconds, validateFlowGraph, withoutTemplateId,
} from "../dist/index.js";

test("errors carry a hint, the wait and the server's own reason", async () => {
  const reply = (status, body, headers = {}) => async () => new Response(body === undefined ? "" : JSON.stringify(body), { status, headers });
  const fail = async (fetch, call) => { try { await call(new DefianceClient({ fetch })); } catch (e) { return e; } assert.fail("no error"); };
  const config = c => c.core.request("GET", "/v1/config");

  const limited = await fail(reply(429, {}, { "Retry-After": "30" }), config);
  assert.ok(limited instanceof DefianceApiError);
  assert.equal(limited.retryAfterMs, 30_000);
  assert.match(limited.hint, /Wait 30 seconds/);

  const daily = await fail(reply(429, { code: "daily_limit", message: "Daily backtest limit reached." }), config);
  assert.match(daily.hint, /resets at 00:00 UTC/);
  assert.match((await fail(reply(429, { code: "daily_budget_exceeded" }), config)).hint, /00:00 UTC/);
  assert.equal(daily.code, "daily_limit");
  assert.match(daily.message, /HTTP 429\): Daily backtest limit reached\./);

  assert.match((await fail(reply(401, { code: "ai_sign_in" }), config)).hint, /guest allowance/);
  assert.match((await fail(reply(401, { error: "unauthorized" }), config)).hint, /expired/);
  assert.match((await fail(reply(400, {}), config)).hint, /flow catalog/);
  assert.match((await fail(reply(503, ""), config)).hint, /busy/);

  const explained = await fail(reply(422, { code: "invalid_flow", message: "Unknown block type 'data-nope' on node 'a'." }), config);
  assert.equal(explained.hint, undefined, "a reply that explains itself needs no hint");
  assert.equal(explained.reason, "Unknown block type 'data-nope' on node 'a'.");
  assert.equal(explained.code, "invalid_flow");
});

test("Retry-After reads seconds and dates", () => {
  assert.equal(retryAfterMilliseconds("2"), 2000);
  assert.equal(retryAfterMilliseconds(new Date(61_000).toUTCString(), 1_000), 60_000);
  assert.equal(retryAfterMilliseconds("soon"), undefined);
  assert.deepEqual(errorAdvice(200, {}, null), {});
});

test("FlowGraph checks: node types on request, and the template trap", () => {
  const graph = { id: "g", name: "g", version: 1, templateId: "cs-vol-mom-ls", nodes: [{ id: "a", type: "data-nope", x: 0, y: 0, params: {} }], edges: [] };
  assert.deepEqual(validateFlowGraph(graph), []);
  assert.deepEqual(validateFlowGraph(graph, { checkNodeTypes: true }), ["node a has a type not in the flow catalog: data-nope"]);
  const copy = withoutTemplateId(graph);
  assert.equal("templateId" in copy, false);
  assert.equal(graph.templateId, "cs-vol-mom-ls", "the original is left alone");
  copy.nodes[0].params.x = 1;
  assert.deepEqual(graph.nodes[0].params, {}, "the copy is deep");
  assert.equal(isStoredTemplateReport(graph, { engine_version: "cs-vol-mom-ls-v1" }), true);
  assert.equal(isStoredTemplateReport(graph, { engine_version: "cs-vol-mom-ls" }), true);
  assert.equal(isStoredTemplateReport(graph, { engine_version: "flow-parquet-fast-v11" }), false);
  assert.equal(isStoredTemplateReport(copy, { engine_version: "cs-vol-mom-ls-v1" }), false);
});

test("live actions: the fields people get wrong are caught before sending", () => {
  assert.deepEqual(checkLiveAction({ action: "execute_live", venue: "hyperliquid", instrument: "BTC", side: "buy", notionalUsd: 10.5 }), []);
  assert.match(checkLiveAction({ action: "close_position", venue: "hyperliquid", instrument: "BTC", side: "sell", notionalUsd: 10 }).join(), /'long' or 'short', not 'buy' or 'sell'/);
  assert.match(checkLiveAction({ action: "close_position", venue: "defiance", instrument: "BTC", side: "long", notionalUsd: 10 }).join(), /close from their run/);
  assert.match(checkLiveAction({ action: "cancel_live", venue: "hyperliquid", instrument: "BTC", orderId: 631068621852 }).join(), /orderId must be a string/);
  assert.match(checkLiveAction({ action: "cancel_live", venue: "hyperliquid", orderId: "7" }).join(), /instrument is required/);
  assert.deepEqual(checkLiveAction({ action: "route_agent_capital", venue: "hyperliquid", amountUnits: parseUsdcUnits(12) }), []);
  for (const amountUnits of ["12", "12.00", "999999", 12000000])
    assert.match(checkLiveAction({ action: "route_agent_capital", venue: "hyperliquid", amountUnits }).join(), /6 decimals/);
  assert.throws(() => liveActionBody({ action: "execute_live", venue: "kraken", instrument: "", side: "long", notionalUsd: -1 }),
    e => e instanceof RangeError && (e.message.match(/;/g) ?? []).length === 3);
  assert.deepEqual(liveActionBody({ action: "cancel_live", venue: "lighter", instrument: "ETH", orderId: "7" }), { action: "cancel_live", venue: "lighter", instrument: "ETH", orderId: "7" });
});
