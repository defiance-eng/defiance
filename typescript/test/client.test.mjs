import assert from "node:assert/strict";
import test from "node:test";
import { DefianceClient, DefianceApiError } from "../dist/index.js";

const json = (value, init) => Response.json(value, init);
const id = "604687bc-a062-42fd-915b-d8e40c877a6e";

test("calls the two production hosts on their own paths and retains opaque query cursors", async () => {
  const seen = [];
  const client = new DefianceClient({ walletSession: "private", fetch: async (url, init) => {
    seen.push([url.href, init.headers.get("authorization")]);
    return json({ items: [], next: null });
  }});
  await client.markets.list({ limit: 7, q: "A & B" });
  await client.markets.get("views:123/456");
  await client.studio.flowMarkets({ kind: "views", cursor: "abc==" });
  assert.deepEqual(seen, [
    ["https://api.defiance.so/v1/markets?limit=7&q=A+%26+B", null],
    ["https://api.defiance.so/v1/markets/views%3A123%2F456", null],
    ["https://defiance.so/api/dee/flow-markets/?kind=views&cursor=abc%3D%3D", null],
  ]);
});

test("an untyped caller cannot use an arbitrary URL, path or method", async () => {
  let calls = 0;
  const client = new DefianceClient({ fetch: async () => { calls++; return json({}); } });
  for (const path of ["/v1/admin/context", "//other.example/path", "https://other.example/", "/v1/../healthz"]) {
    await assert.rejects(client.core.request("GET", path), /Unknown Defiance operation/);
  }
  for (const value of ["", ".", ".."]) await assert.rejects(client.markets.get(value), /path parameter/);
  await assert.rejects(client.core.request("DELETE", "/v1/markets"), /Unknown Defiance operation/);
  assert.throws(() => new DefianceClient({ coreUrl: "http://example.org" }));
  assert.equal(calls, 0);
});

test("wallet and Privy credentials go only to their declared operations", async () => {
  let current = "wallet-one";
  const seen = [];
  const client = new DefianceClient({
    walletSession: () => current,
    privyAccessToken: "privy-user",
    fetch: async (url, init) => { seen.push([url.pathname, init.headers.get("Authorization"), init.headers.get("Origin")]); return json({}); },
  });
  await client.core.request("GET", "/v1/account");
  current = "wallet-two";
  await client.studio.request("GET", "/api/dee/workspace/");
  await client.studio.request("POST", "/api/dee/move/", { body: {} });
  await client.studio.request("GET", "/api/dee/vault-stats/");
  assert.deepEqual(seen, [
    ["/v1/account", "Bearer wallet-one", "https://defiance.so"],
    ["/api/dee/workspace/", "Bearer wallet-two", "https://defiance.so"],
    ["/api/dee/move/", "Bearer privy-user", "https://defiance.so"],
    ["/api/dee/vault-stats/", null, null],
  ]);
});

test("guest backtests poll by their original id with a client-local path-scoped cookie", async () => {
  const seen = [];
  const fetch = async (url, init) => {
    seen.push([url.pathname, init.headers.get("cookie"), init.body && JSON.parse(init.body)]);
    if (seen.length === 1) return json({ id, status: "queued" }, { status: 202, headers: {
      "set-cookie": "dee_replay_guest=opaque; Secure; HttpOnly; Path=/api/dee/backtest; Max-Age=86400",
    }});
    return json({ id, status: "done" });
  };
  const client = new DefianceClient({ fetch });
  const job = await client.studio.backtest({ id, prompt: "Research BTC" });
  assert.equal(job.status, "queued");
  assert.equal((await client.studio.getBacktest(job.id)).status, "done");
  await client.studio.flowMarkets();
  await new DefianceClient({ fetch }).studio.getBacktest(id);
  assert.deepEqual(seen, [
    ["/api/dee/backtest/", null, { id, prompt: "Research BTC" }],
    ["/api/dee/backtest/", "dee_replay_guest=opaque", { id }],
    ["/api/dee/flow-markets/", null, undefined],
    ["/api/dee/backtest/", null, { id }],
  ]);
});

test("Studio chat supports both immediate SSE and buffered JSON with an opaque polling ID", async () => {
  const requests = [];
  const client = new DefianceClient({ fetch: async (url, init) => {
    requests.push([url.href, init.headers.get("accept")]);
    if (requests.length === 1) return new Response("event: done\ndata: {}\n\n", { headers: { "Content-Type": "text/event-stream; charset=utf-8" } });
    return json({ jobId: "abc.signed", status: requests.length === 2 ? "running" : "done" });
  }});
  const options = { accept: "text/event-stream", body: { prompt: "Explain this replay" } };
  const stream = await client.studio.request("POST", "/api/dee/studio-chat/", options);
  assert.match(await new Response(stream).text(), /event: done/);
  const job = await client.studio.request("POST", "/api/dee/studio-chat/", options);
  assert.equal((await client.studio.getResearch(job.jobId)).status, "done");
  assert.equal(requests[2][0], "https://defiance.so/api/dee/studio-chat/?jobId=abc.signed");
});

test("reports preserve their HTML body and 204 sign-out has no JSON body", async () => {
  const client = new DefianceClient({ fetch: async (url) => url.pathname.endsWith("/report/")
    ? new Response("<article>Results</article>", { headers: { "content-type": "text/html" } })
    : new Response(null, { status: 204 }) });
  assert.equal(await client.studio.request("GET", "/api/dee/strategies/report/", { query: { id: "report-id" } }), "<article>Results</article>");
  assert.equal(await client.core.request("POST", "/v1/auth/logout"), undefined);
});

test("retains HTTP errors and retry information without replaying actions", async () => {
  let calls = 0;
  const client = new DefianceClient({ fetch: async (_url, init) => {
    calls++;
    assert.equal(init.redirect, "error");
    return json({ code: "ai_limit" }, { status: 429, headers: { "retry-after": "30" } });
  }});
  await assert.rejects(client.studio.backtest({ id, prompt: "test" }), err => {
    assert.ok(err instanceof DefianceApiError);
    assert.equal(err.status, 429);
    assert.equal(err.retryAfter, "30");
    assert.deepEqual(err.body, { code: "ai_limit" });
    return true;
  });
  assert.equal(calls, 1);
});
