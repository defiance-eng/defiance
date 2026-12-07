import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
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
  await client.studio.pmRegistry({ category: "crypto", venue: "kalshi", limit: 25 });
  await client.studio.pmRegistry();
  assert.deepEqual(seen, [
    ["https://api.defiance.so/v1/markets?limit=7&q=A+%26+B", null],
    ["https://api.defiance.so/v1/markets/views%3A123%2F456", null],
    ["https://defiance.so/api/dee/flow-markets/?kind=views&cursor=abc%3D%3D", null],
    ["https://defiance.so/api/dee/pm-registry/?category=crypto&venue=kalshi&limit=25", null],
    ["https://defiance.so/api/dee/pm-registry/", null],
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

test("concurrent first guest starts keep every research job and only serialize cookie creation", async () => {
  for (const path of ["/api/dee/studio-chat/", "/api/dee/backtest/"]) {
    const isChat = path.endsWith("/studio-chat/");
    const name = isChat ? "dee_quant_guest" : "dee_replay_guest";
    const jobs = new Map();
    let issued = 0, active = 0, peak = 0;
    const client = new DefianceClient({ fetch: async (url, init) => {
      const body = init.body && JSON.parse(init.body);
      const cookie = init.headers.get("cookie");
      if (!body?.prompt) {
        const job = isChat ? url.searchParams.get("jobId") : body.id;
        return jobs.get(job) === cookie ? json({ status: "done" }) : json({}, { status: 404 });
      }
      const identity = cookie ?? (name + "=guest" + ++issued);
      peak = Math.max(peak, ++active);
      await nextTurn();
      active--;
      const job = isChat ? body.prompt + ".proof" : body.id;
      jobs.set(job, identity);
      const headers = cookie ? {} : { "Set-Cookie": identity + "; Path=" + path + "; Secure; HttpOnly" };
      return json(isChat ? { jobId: job } : { id: job }, { status: 202, headers });
    }});
    const submissions = await Promise.all([1, 2, 3].map(i => client.studio.request("POST", path, {
      body: isChat ? { prompt: String(i) } : { id: crypto.randomUUID(), prompt: String(i) },
    })));
    for (const job of submissions) {
      const polled = isChat ? await client.studio.getResearch(job.jobId) : await client.studio.getBacktest(job.id);
      assert.equal(polled.status, "done");
    }
    assert.equal(issued, 1);
    assert.equal(peak, 2, "the remaining starts can run concurrently after the cookie arrives");
  }
});

test("an aborted guest waiter and a failed initial request release subsequent starts", async () => {
  let release, calls = 0;
  const paused = new Promise(resolve => { release = resolve; });
  const client = new DefianceClient({ fetch: async () => {
    if (++calls === 1) {
      await paused;
      throw new Error("test connection lost");
    }
    return json({ status: "queued" });
  }});
  const start = signal => client.studio.backtest({ id, prompt: "Replay" }, signal);
  const first = start();
  const controller = new AbortController();
  const cancelled = start(controller.signal);
  controller.abort();
  await assert.rejects(cancelled, { name: "AbortError" });
  assert.equal(calls, 1);
  const next = start();
  release();
  await assert.rejects(first, /connection lost/);
  assert.equal((await next).status, "queued");
  assert.equal(calls, 2);
});

test("position close fractions must preserve the requested proportion before reaching preview", async () => {
  const submitted = [];
  const client = new DefianceClient({ fetch: async (_url, init) => {
    submitted.push(JSON.parse(init.body).closeFraction);
    return json({ confirmation: {} });
  }});
  const body = { action: "close_position", venue: "lighter", instrument: "BTC", side: "long", notionalUsd: 25 };
  const preview = closeFraction => client.studio.request("POST", "/api/dee/strategies/", { body: { ...body, closeFraction } });
  for (const fraction of [0.01, 1.01, NaN, Infinity, null, "0.5"]) {
    await assert.rejects(preview(fraction), RangeError);
  }
  for (const fraction of [undefined, 0.1, 0.5, 1]) await preview(fraction);
  assert.deepEqual(submitted, [undefined, 0.1, 0.5, 1]);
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
