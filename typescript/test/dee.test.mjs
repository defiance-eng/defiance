import assert from "node:assert/strict";
import test from "node:test";
import { DefianceClient, DEE_VIEWS_MARKET, corePlan } from "../dist/index.js";

const json = (value, init) => Response.json(value, init);
const TOKEN = "0x" + "ab".repeat(32);
const STATE = { access: { granted: true }, cash: "25000000", limits: { maxCash: "500000000", networkFee: "22900" }, run: null };
const PLAN = {
  market: { kind: "compute", product: "exchange-btc", marketId: "0xbtc", name: "Bitcoin", maxLeverage: 100 },
  strategy: "win", cash: "25000000", size: { min: "1000000", max: "5000000" }, side: "long",
};

function fakeDefiance() {
  const requests = [];
  const fetch = async (url, init) => {
    const request = { method: init.method, host: url.host, path: url.pathname, query: url.searchParams,
      body: init.body ? JSON.parse(init.body) : undefined, auth: init.headers.get("authorization") };
    requests.push(request);
    if (request.path === "/v1/dee") return json(STATE);
    if (request.path === "/v1/games/mindshare/attention") {
      return json({ markets: [
        { id: "att-sol", kind: "attention-linear-daily-v1", buyable: true, share: 2, topics: [{ name: "Solana" }], a: "solana" },
        { id: "att-btc", kind: "attention-linear-daily-v1", buyable: true, share: 32, displayName: "Bitcoin", a: "bitcoin" },
        { id: "att-eth", kind: "attention-linear-daily-v1", buyable: true, share: 11, a: "ethereum" },
        { id: "att-closed", kind: "attention-linear-daily-v1", buyable: false, share: 50, a: "closed" },
      ] });
    }
    if (request.path === "/v1/markets") return json({ items: [{ product: "exchange-btc" }, { product: "gpu-h100" }, { product: "equity-nvda" }], nextCursor: null });
    if (request.path === "/v1/indices") {
      return json({ items: [
        { product: "exchange-btc", id: "0xbtc", name: "Bitcoin", tradingEnabled: true, status: "ready", maxLeverage: 100 },
        { product: "gpu-h100", id: "0xh100", name: "H100 Compute", tradingEnabled: false, status: "ready", maxLeverage: 5 },
        { product: "equity-nvda", id: "0xnvda", name: "NVIDIA", tradingEnabled: true, status: "ready", maxLeverage: 25 },
      ] });
    }
    if (request.path === "/api/dee/chat/") return json({ reply: "Here’s that as a plan.", plan: PLAN });
    if (request.path === "/v1/dee/replay") return json({ replay: { rounds: 4, wins: 3 }, cost: { bps: 12, rounds: 4 }, perDay: "48000" });
    if (request.path === "/v1/dee/commands") return json({ id: request.body.id, status: "queued" });
    if (request.path === "/v1/dee/runs") return json([]);
    return json({ items: [] });
  };
  return { fetch, requests };
}

test("dee.chat sends Dee the account's state and the markets it may trade", async () => {
  const upstream = fakeDefiance();
  const client = new DefianceClient({ walletSession: TOKEN, fetch: upstream.fetch });
  const answer = await client.dee.chat({ text: "Set up a plan on Bitcoin", history: [{ role: "user", text: "hi" }] });
  assert.deepEqual(answer.plan, PLAN);

  const sent = upstream.requests.find(r => r.path === "/api/dee/chat/");
  assert.equal(sent.host, "defiance.so");
  assert.equal(sent.auth, `Bearer ${TOKEN}`);
  assert.deepEqual(sent.body.state, STATE);
  assert.equal(sent.body.available, "25000000");
  assert.deepEqual(sent.body.history, [{ role: "user", text: "hi" }]);
  // The site's order: two largest attention markets, new posts, first open forward market, the rest.
  assert.deepEqual(sent.body.markets, [
    { kind: "mindshare", product: "attention", marketId: "att-btc", name: "Bitcoin" },
    { kind: "mindshare", product: "attention", marketId: "att-eth", name: "ethereum" },
    DEE_VIEWS_MARKET,
    { kind: "compute", product: "exchange-btc", marketId: "0xbtc", name: "Bitcoin", maxLeverage: 100 },
    { kind: "mindshare", product: "attention", marketId: "att-sol", name: "Solana" },
    { kind: "compute", product: "equity-nvda", marketId: "0xnvda", name: "NVIDIA", maxLeverage: 25 },
  ]);
  assert.deepEqual(upstream.requests.filter(r => r.method !== "GET").map(r => r.path), ["/api/dee/chat/"]);

  // The market list is kept for a minute; the state is read for every message.
  const before = upstream.requests.length;
  await client.dee.chat({ text: "And Ethereum?" });
  assert.deepEqual(upstream.requests.slice(before).map(r => r.path).sort(), ["/api/dee/chat/", "/v1/dee"]);

  // The list a caller gets is its own: changing it changes neither the kept list nor the shared market.
  const mine = await client.dee.markets();
  mine.pop();
  delete mine[3].maxLeverage;
  mine[2].name = "changed";
  const again = await client.dee.markets();
  assert.equal(again.length, 6);
  assert.equal(again[3].maxLeverage, 100);
  assert.equal(DEE_VIEWS_MARKET.name, "New posts");

  // A caller can supply its own context; then nothing else is read.
  const own = upstream.requests.length;
  await client.dee.chat({ text: "hello", state: null, markets: [DEE_VIEWS_MARKET], available: "1000000" });
  assert.deepEqual(upstream.requests.slice(own).map(r => r.path), ["/api/dee/chat/"]);
  assert.deepEqual(upstream.requests.at(-1).body, { text: "hello", markets: [DEE_VIEWS_MARKET], state: null, available: "1000000" });
});

test("dee.replay and a start command send the plan in the form the venue accepts", async () => {
  const upstream = fakeDefiance();
  const client = new DefianceClient({ walletSession: TOKEN, fetch: upstream.fetch });
  const venueMarket = { kind: "compute", product: "exchange-btc", marketId: "0xbtc", name: "Bitcoin" };
  assert.deepEqual(corePlan(PLAN).market, venueMarket);
  assert.equal(PLAN.market.maxLeverage, 100, "the caller's plan is not changed");

  const replay = await client.dee.replay(PLAN);
  assert.equal(replay.replay.wins, 3);
  assert.deepEqual(upstream.requests.at(-1).body, { plan: { ...PLAN, market: venueMarket } });
  assert.equal(upstream.requests.at(-1).host, "api.defiance.so");

  const started = await client.dee.command({ kind: "start", plan: PLAN });
  assert.equal(started.status, "queued");
  const start = upstream.requests.at(-1);
  assert.equal(start.path, "/v1/dee/commands");
  assert.match(start.body.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4/);
  assert.deepEqual(start.body, { id: start.body.id, kind: "start", plan: { ...PLAN, market: venueMarket } });

  // The same id resends the same command, which is how its status is read.
  await client.dee.command({ id: "cmd-1", kind: "stop" });
  assert.deepEqual(upstream.requests.at(-1).body, { id: "cmd-1", kind: "stop" });
  await client.dee.command({ id: "cmd-2", kind: "resize", size: { min: "1000000", max: "2000000" } });
  assert.deepEqual(upstream.requests.at(-1).body, { id: "cmd-2", kind: "resize", size: { min: "1000000", max: "2000000" } });
  await client.dee.command({ id: "cmd-3", kind: "remember", note: { text: "Never short" } });
  assert.deepEqual(upstream.requests.at(-1).body, { id: "cmd-3", kind: "remember", note: { source: "person", text: "Never short" } });
  await client.dee.command({ id: "cmd-3b", kind: "remember", note: { text: "Never short", source: undefined } });
  assert.equal(upstream.requests.at(-1).body.note.source, "person");
  await client.dee.command({ id: "cmd-4", kind: "forget", note: { id: "note-1" } });
  assert.deepEqual(upstream.requests.at(-1).body, { id: "cmd-4", kind: "forget", note: { id: "note-1" } });
});

test("dee state and run reads go to the venue with the wallet session", async () => {
  const upstream = fakeDefiance();
  const client = new DefianceClient({ walletSession: TOKEN, fetch: upstream.fetch });
  await client.dee.state();
  await client.dee.runs();
  await client.dee.runTrades("run/1");
  await client.dee.runEvents("run-2", 40);
  assert.deepEqual(upstream.requests.map(r => r.path + (r.query.size ? "?" + r.query : "")), [
    "/v1/dee", "/v1/dee/runs", "/v1/dee/runs/run%2F1/trades", "/v1/dee/runs/run-2/events?after=40",
  ]);
  assert.ok(upstream.requests.every(r => r.auth === `Bearer ${TOKEN}` && r.host === "api.defiance.so"));
});

test("studio.runBacktest starts a job and polls until it is no longer queued", async () => {
  const bodies = [];
  let polls = 0;
  const client = new DefianceClient({ fetch: async (_url, init) => {
    const body = JSON.parse(init.body);
    bodies.push(body);
    if (body.prompt) return json({ id: body.id, status: "queued" }, { status: 202 });
    polls += 1;
    return json(polls < 2 ? { id: body.id, status: "queued" } : { id: body.id, status: "done", result: { reply: "ok" } });
  }});
  const job = await client.studio.runBacktest({ prompt: "Backtest BTC" }, { pollMs: 250 });
  assert.equal(job.status, "done");
  assert.match(bodies[0].id, /^[0-9a-f]{8}-[0-9a-f]{4}-4/);
  assert.deepEqual(bodies.slice(1), [{ id: bodies[0].id }, { id: bodies[0].id }]);

  // When time runs out the queued job is returned, with its id for a later getBacktest.
  const slow = new DefianceClient({ fetch: async (_url, init) => json({ id: JSON.parse(init.body).id, status: "queued" }) });
  const pending = await slow.studio.runBacktest({ id: "6bae9008-8ad7-4f35-86a4-bb970ca2ce71", prompt: "x" }, { pollMs: 250, timeoutMs: 600 });
  assert.equal(pending.status, "queued");
  assert.equal(pending.id, "6bae9008-8ad7-4f35-86a4-bb970ca2ce71");

  const stopped = new AbortController();
  const waiting = slow.studio.runBacktest({ prompt: "x" }, { pollMs: 1000, signal: stopped.signal });
  setTimeout(() => stopped.abort(new Error("stop")), 100);
  await assert.rejects(waiting, /stop/);
});
