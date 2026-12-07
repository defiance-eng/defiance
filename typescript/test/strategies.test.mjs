import assert from "node:assert/strict";
import test from "node:test";
import { DefianceClient } from "../dist/index.js";

const JOB_ID = "604687bc-a062-42fd-915b-d8e40c877a6e";
const ROOT_ID = "9b2f5a10-2e1c-4d3a-9e81-112233445566";

test("client.strategies covers workspace, shelf, drafts, edits, backtest actions, versions, and HTML reports", async () => {
  const seen = [];
  const client = new DefianceClient({
    walletSession: "0xsession",
    fetch: async (url, init) => {
      const target = new URL(url);
      const body = init.body ? JSON.parse(init.body) : undefined;
      seen.push({
        method: init.method,
        path: target.pathname + target.search,
        auth: init.headers.get("authorization"),
        origin: init.headers.get("origin"),
        accept: init.headers.get("accept"),
        body,
      });
      if (target.pathname === "/api/dee/strategies/report/") {
        return new Response("<html><body>Report</body></html>", {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }
      if (body?.action === "create_draft") {
        return Response.json({ strategy: { id: "strat-1" }, strategies: [], marketplace: [], pods: [] }, { status: 201 });
      }
      if (body?.action === "compare_versions") {
        return Response.json({ left: { version: "v1" }, right: { version: "v2" }, diff: [] });
      }
      if (body?.action === "strategy_replay_status") {
        return Response.json({ status: "done", report: { equity: 1.2 }, version: body.version, jobId: JOB_ID });
      }
      return Response.json({ strategy: { id: "strat-1" }, reply: "ok", strategies: [], marketplace: [] });
    },
  });

  const ws = await client.strategies.workspace();
  assert.deepEqual(ws.strategies, []);
  await client.strategies.shelf();
  const draft = await client.strategies.createDraft("Buy SOL dips");
  assert.equal(draft.strategy.id, "strat-1");
  await client.strategies.chatEdit({
    strategyId: "strat-1",
    prompt: "Tighten stop",
    aiProvider: "anthropic",
    aiModel: "claude-haiku-5-5",
    costBps: 12,
    requestReplay: true,
  });
  await client.strategies.runBacktest({ strategyId: "strat-1", costBps: 10 });
  const status = await client.strategies.replayStatus("strat-1", "v2");
  assert.equal(status.status, "done");
  const cmpDefault = await client.strategies.compareVersions("strat-1");
  assert.equal(cmpDefault.left.version, "v1");
  await client.strategies.compareVersions("strat-1", { leftVersion: "v1", rightVersion: "v3" });
  const html = await client.strategies.reportHtml("strat-1-v2");
  assert.equal(html, "<html><body>Report</body></html>");

  assert.deepEqual(
    seen.map(s => [s.method, s.path, s.body]),
    [
      ["GET", "/api/dee/strategies/", undefined],
      ["GET", "/api/dee/strategies/?view=shelf", undefined],
      ["POST", "/api/dee/strategies/", { action: "create_draft", prompt: "Buy SOL dips" }],
      [
        "POST",
        "/api/dee/strategies/",
        {
          action: "chat_edit",
          strategyId: "strat-1",
          prompt: "Tighten stop",
          aiProvider: "anthropic",
          aiModel: "claude-haiku-5-5",
          costBps: 12,
          requestReplay: true,
        },
      ],
      ["POST", "/api/dee/strategies/", { action: "run_backtest", strategyId: "strat-1", costBps: 10 }],
      ["POST", "/api/dee/strategies/", { action: "strategy_replay_status", strategyId: "strat-1", version: "v2" }],
      ["POST", "/api/dee/strategies/", { action: "compare_versions", strategyId: "strat-1" }],
      [
        "POST",
        "/api/dee/strategies/",
        { action: "compare_versions", strategyId: "strat-1", leftVersion: "v1", rightVersion: "v3" },
      ],
      ["GET", "/api/dee/strategies/report/?id=strat-1-v2", undefined],
    ],
  );
  assert.equal(seen.at(-1).accept, "text/html");
  assert.ok(seen.every(s => s.auth === "Bearer 0xsession" && s.origin === "https://defiance.so"));

  for (const badId of ["", "../etc", "has space", "a".repeat(121)]) {
    await assert.rejects(client.strategies.reportHtml(badId), TypeError);
  }
});

test("client.strategies.waitForReplay polls until done, respects timeoutMs=0, and aborts cleanly", async () => {
  let polls = 0;
  const client = new DefianceClient({
    walletSession: "0xsession",
    fetch: async () => {
      polls += 1;
      if (polls === 1) return Response.json({ status: "queued" });
      return Response.json({ status: "done", version: "v1", jobId: JOB_ID, report: {} });
    },
  });

  const immediate = await client.strategies.waitForReplay("strat-1", "v1", { timeoutMs: 0 });
  assert.equal(immediate.status, "queued");
  assert.equal(polls, 1);

  polls = 0;
  const finished = await client.strategies.waitForReplay("strat-1", "v1", { timeoutMs: 2000, pollMs: 10 });
  assert.equal(finished.status, "done");
  assert.equal(polls, 2);

  polls = 0;
  const stuck = new DefianceClient({
    walletSession: "0xsession",
    fetch: async () => Response.json({ status: "queued" }),
  });
  const ac = new AbortController();
  setTimeout(() => ac.abort(new Error("stop polling")), 30);
  await assert.rejects(
    stuck.strategies.waitForReplay("strat-1", "v1", { timeoutMs: 5000, pollMs: 250, signal: ac.signal }),
    /stop polling/,
  );
});

test("client.strategies tested-strategy save, list, read, and delete actions", async () => {
  const bodies = [];
  const client = new DefianceClient({
    walletSession: "0xsession",
    fetch: async (url, init) => {
      assert.equal(new URL(url).pathname, "/api/dee/tested/");
      const body = JSON.parse(init.body);
      bodies.push(body);
      if (body.action === "save") return Response.json({ version: { jobId: body.jobId, strategyId: body.strategyId ?? body.jobId } });
      if (body.action === "list") return Response.json({ strategies: [], next: null });
      if (body.action === "read") return Response.json({ strategy: { id: body.strategyId, history: [] } });
      return Response.json({ ok: true, id: body.strategyId });
    },
  });

  const saved = await client.strategies.saveTested({ jobId: JOB_ID, strategyId: ROOT_ID, name: "SOL OI v2" });
  assert.equal(saved.version.strategyId, ROOT_ID);
  assert.deepEqual(await client.strategies.listTested(), { strategies: [], next: null });
  await client.strategies.listTested(24);
  assert.equal((await client.strategies.readTested(ROOT_ID)).strategy.id, ROOT_ID);
  assert.deepEqual(await client.strategies.deleteTested(ROOT_ID), { ok: true, id: ROOT_ID });

  assert.deepEqual(bodies, [
    { action: "save", jobId: JOB_ID, strategyId: ROOT_ID, name: "SOL OI v2" },
    { action: "list" },
    { action: "list", after: 24 },
    { action: "read", strategyId: ROOT_ID },
    { action: "delete", strategyId: ROOT_ID },
  ]);

  for (const badAfter of [-1, 1.5, NaN]) {
    await assert.rejects(client.strategies.listTested(badAfter), RangeError);
  }
});

test("strategies.waitForReplay keeps asking when a just-queued replay reads as missing", async () => {
  let reads = 0;
  const client = new DefianceClient({ walletSession: "0x" + "ab".repeat(32), fetch: async () => {
    reads += 1;
    if (reads === 1) return Response.json({}, { status: 404 });
    if (reads === 2) return Response.json({ status: "queued" });
    return Response.json({ status: "done", report: { return_pct: 1 }, version: "v1", jobId: "job" });
  }});
  const done = await client.strategies.waitForReplay("draft-1", "v1", { pollMs: 250 });
  assert.equal(done.status, "done");
  assert.equal(reads, 3);

  // A version that stays missing is still reported, once the wait is over.
  const missing = new DefianceClient({ walletSession: "0x" + "ab".repeat(32), fetch: async () => Response.json({}, { status: 404 }) });
  await assert.rejects(missing.strategies.waitForReplay("draft-1", "v9", { pollMs: 250, timeoutMs: 600 }), error => error.status === 404);
});
