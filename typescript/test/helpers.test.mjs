import assert from "node:assert/strict";
import test from "node:test";
import { hashTypedData } from "viem";
import { DefianceClient } from "../dist/client.js";
import {
  HYPEREVM_CHAIN_ID,
  HYPEREVM_DEPLOYMENT,
  defianceFundingForwarderDomain,
  defianceHouseDomain,
  defianceNvdaCloseDomain,
  defianceVaultDomain,
  formatUsdcUnits,
  parseUsdcUnits,
} from "../dist/contracts.js";
import { FlowBuilder, FLOW_CATALOG_NODES, validateFlowGraph } from "../dist/flow.js";
import {
  authenticateWithWallet,
  buildFundingDepositIntentTypedData,
  buildHouseQuoteTypedData,
  buildNvdaCloseTypedData,
  buildVaultQuoteTypedData,
  createWalletSessionManager,
  signHouseQuote,
} from "../dist/signing.js";
import { parseSseStream, streamAccount, streamDee, streamStudioChat, StreamHttpError } from "../dist/streams.js";

test("NVIDIA forward-close digest matches Core's fixed execution-rules vector", () => {
  // The pre-cutover chain and synthetic House reproduce the Rust and frontend fixtures.
  const domain = defianceNvdaCloseDomain("0x" + "5".repeat(40), 4663);
  const message = {
    id: "0x" + "1".repeat(64), betId: "0x" + "2".repeat(64),
    user: "0x" + "3".repeat(40), termsHash: "0x" + "4".repeat(64),
    ruleHash: "0x3ea21e33badfe85cd8d0115ced57c65df56e8b860d46be865d490f1044eac5ba",
    deadline: "1800000000",
  };
  const typed = buildNvdaCloseTypedData(message, domain);
  assert.equal(hashTypedData(typed), "0x2ee651cc09c7f59227abf0a9cf386e170b8fb97840e7ab50536c03b2728c568d");
  assert.throws(() => buildNvdaCloseTypedData({ ...message, deadline: -1n }, domain), RangeError);
});

test("HyperEVM deployment constants and USDC base-unit math", () => {
  assert.equal(HYPEREVM_CHAIN_ID, 999);
  assert.equal(HYPEREVM_DEPLOYMENT.collateral, "0xb88339cb7199b77e23db6e890353e22632ba630f");
  assert.equal(defianceHouseDomain().name, "DefianceHouse");
  assert.equal(defianceHouseDomain().version, "3");
  assert.equal(defianceVaultDomain().name, "DefianceVault");
  assert.equal(defianceVaultDomain().version, "2");
  assert.equal(defianceFundingForwarderDomain().name, "Defiance Funding");
  assert.equal(defianceFundingForwarderDomain().version, "1");

  assert.equal(parseUsdcUnits("12.50"), "12500000");
  assert.equal(parseUsdcUnits(0), "0");
  assert.equal(formatUsdcUnits("12500000"), "12.500000");
  assert.equal(formatUsdcUnits("12500000", true), "12.5");
  assert.equal(formatUsdcUnits(-1500000n, true), "-1.5");
  assert.throws(() => parseUsdcUnits("1.0000001"), RangeError);
  assert.throws(() => parseUsdcUnits(0.0000006), RangeError);
  assert.throws(() => parseUsdcUnits(1e-7), RangeError);
  assert.equal(parseUsdcUnits(1e-6), "1");
  assert.throws(() => parseUsdcUnits(-1), RangeError);
  assert.throws(() => parseUsdcUnits(Number.NaN), RangeError);
});

test("EIP-712 typed data builders convert decimal integer strings to bigint", async () => {
  const quoteTyped = buildHouseQuoteTypedData({
    id: "0x" + "11".repeat(32),
    user: "0x" + "22".repeat(20),
    marketId: "0x" + "33".repeat(32),
    groupId: 2,
    termsHash: "0x" + "44".repeat(32),
    resolver: "0x41f1cec701991096d7153bc264c0fa289bbd3e57",
    stake: "10000000",
    maxPayout: "20000000",
    entryFee: "50000",
    maxSettlementFee: "10000",
    acceptBefore: 1800000000,
    resolveAfter: 1800086400,
    refundAfter: 1800172800,
    nonce: "7",
  });
  assert.equal(quoteTyped.primaryType, "Quote");
  assert.equal(quoteTyped.domain.version, "3");
  assert.equal(quoteTyped.message.stake, 10_000_000n);
  assert.equal(quoteTyped.message.nonce, 7n);

  const vaultTyped = buildVaultQuoteTypedData({
    user: "0x" + "22".repeat(20),
    action: 0,
    amount: "5000000",
    minOut: "4900000",
    netAssets: "3990492219",
    deficit: "0",
    context: "0x" + "00".repeat(32),
    stateHash: "0x" + "aa".repeat(32),
    nonce: "1",
    deadline: 1800000060,
  });
  assert.equal(vaultTyped.domain.name, "DefianceVault");
  assert.equal(vaultTyped.message.netAssets, 3990492219n);

  const depositTyped = buildFundingDepositIntentTypedData({
    wallet: "0x" + "22".repeat(20),
    house: HYPEREVM_DEPLOYMENT.house,
    executor: "0x" + "55".repeat(20),
    depositId: "0x" + "66".repeat(32),
    balanceBefore: "0",
    minAmount: "1000000",
    maxAmount: "50000000",
    deadline: 1800000600,
  });
  assert.equal(depositTyped.domain.name, "Defiance Funding");
  assert.equal(depositTyped.message.maxAmount, 50_000_000n);

  let seenPrimary = "";
  const sig = await signHouseQuote(
    {
      address: "0x" + "22".repeat(20),
      signMessage: async () => "0x00",
      signTypedData: async (td) => {
        seenPrimary = td.primaryType;
        return "0x" + "ab".repeat(65);
      },
    },
    quoteTyped.message,
  );
  assert.equal(seenPrimary, "Quote");
  assert.equal(sig.length, 132);
});

test("authenticateWithWallet sends Origin header on challenge and verify", async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url: String(url), headers: new Headers(init.headers), redirect: init.redirect, body: JSON.parse(init.body) });
    if (String(url).endsWith("/v1/auth/challenge")) {
      return new Response(
        JSON.stringify({ nonce: "0x" + "aa".repeat(32), message: "Sign in to Defiance", expires: 1900000000 }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(
      JSON.stringify({ token: "0x" + "bb".repeat(32), address: "0x" + "11".repeat(20), expires: 1900600000 }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const session = await authenticateWithWallet(
    {
      address: "0x" + "11".repeat(20),
      signMessage: async (msg) => {
        assert.equal(msg, "Sign in to Defiance");
        return "0x" + "cc".repeat(65);
      },
    },
    { fetch: fakeFetch, origin: "https://defiance.so" },
  );

  assert.equal(session.token, "0x" + "bb".repeat(32));
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.headers.get("origin"), "https://defiance.so");
    assert.equal(call.redirect, "error");
  }

  // Verify createWalletSessionManager caches and renews before expiry
  let currentNow = 1900000000;
  let verifyCount = 0;
  const sessionToken = createWalletSessionManager(
    { address: "0x" + "11".repeat(20), signMessage: async () => "0x" + "cc".repeat(65) },
    {
      nowSeconds: () => currentNow,
      renewBufferSeconds: 60,
      fetch: async (url) => {
        if (String(url).endsWith("/v1/auth/challenge")) {
          return new Response(
            JSON.stringify({ nonce: "0x" + "aa".repeat(32), message: "Sign in to Defiance", expires: currentNow + 300 }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        verifyCount++;
        return new Response(
          JSON.stringify({ token: "0x" + String(verifyCount).padStart(64, "0"), address: "0x" + "11".repeat(20), expires: currentNow + 1000 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    },
  );
  const t1 = await sessionToken();
  const t2 = await sessionToken();
  assert.equal(t1, t2);
  assert.equal(verifyCount, 1);
  currentNow += 950; // within 60s renew buffer
  const t3 = await sessionToken();
  assert.notEqual(t3, t1);
  assert.equal(verifyCount, 2);
});

test("SSE parser handles split CRLF across chunks, heartbeats, multiline data, EOF, and stream errors", async () => {
  // Split \r and \n across separate chunks to ensure no spurious blank-line event flush.
  const chunks = [
    "\ufeff: heartbeat\r",
    "\n\r",
    "\n",
    "event: dee\r",
    "\nid: 7\r",
    "\ndata: {\"state\":{\"enabled\":true},",
    "\"events\":[{\"seq\":1,\"at\":\"2026-12-04T20:00:00Z\",\"kind\":\"buy\",\"detail\":null}]}\r",
    "\n\r",
    "\n",
    // A connection may close before the blank line that completes a frame.
    "event: dee\ndata: {\"state\":{\"enabled\":false},\"events\":[]}",
  ];
  const stream = new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(new TextEncoder().encode(c));
      controller.close();
    },
  });

  const events = [];
  for await (const evt of parseSseStream(stream)) {
    events.push(evt);
  }
  assert.equal(events.length, 1);
  assert.equal(events[0].event, "dee");
  assert.equal(events[0].id, "7");
  assert.equal(events[0].data.state.enabled, true);
  assert.equal(events[0].data.events[0].seq, 1);

  // Distinguish JSON async job response vs SSE stream on studio-chat
  const jsonChunks = [];
  for await (const chunk of streamStudioChat({
    prompt: "Test BTC strategy",
    fetch: async () =>
      new Response(JSON.stringify({ jobId: "job123." + "a".repeat(64) }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }),
  })) {
    jsonChunks.push(chunk);
  }
  assert.equal(jsonChunks.length, 1);
  assert.equal(jsonChunks[0].kind, "json");
  assert.equal(jsonChunks[0].status, 202);
  assert.equal(jsonChunks[0].data.jobId, "job123." + "a".repeat(64));

  const sseChunks = [];
  for await (const chunk of streamStudioChat({
    prompt: "Test BTC strategy",
    fetch: async () =>
      new Response("event: step\r\ndata: {\"stage\":\"plan\"}\r\n\r\n", {
        status: 200,
        headers: { "Content-Type": "text/event-stream; charset=utf-8" },
      }),
  })) {
    sseChunks.push(chunk);
  }
  assert.equal(sseChunks.length, 1);
  assert.equal(sseChunks[0].kind, "sse");
  assert.equal(sseChunks[0].event.event, "step");
  assert.equal(sseChunks[0].event.data.stage, "plan");

  await assert.rejects(
    async () => {
      for await (const _ of streamDee({
        bearerToken: "0x" + "11".repeat(32),
        fetch: async () => new Response('{"error":"too many streams"}', { status: 429, headers: { "retry-after": "2" } }),
      })) {
        // unreachable
      }
    },
    (err) => err instanceof StreamHttpError && err.status === 429 && err.retryAfter === "2",
  );
});

test("both Core stream helpers use the validated service origin and redirect policy", async () => {
  for (const [open, expected] of [[streamAccount, "/v1/account/stream"], [streamDee, "/v1/dee/stream"]]) {
    let calls = 0;
    const options = { bearerToken: "fixture", fetch: async (url, init) => {
      calls++;
      assert.equal(url.origin, "http://127.0.0.1:8000");
      assert.equal(url.pathname, expected);
      assert.equal(init.redirect, "error");
      assert.equal(init.headers.get("Authorization"), "Bearer fixture");
      assert.equal(init.headers.get("Accept"), "text/event-stream");
      assert.equal(init.headers.get("Origin"), "https://defiance.so");
      return new Response("event: test\ndata: {}\n\n", { headers: { "Content-Type": "text/event-stream" } });
    }};
    await assert.rejects(open({ ...options, baseUrl: "http://example.invalid" }).next(), TypeError);
    assert.equal(calls, 0);
    const stream = open({ ...options, baseUrl: "http://127.0.0.1:8000" });
    assert.equal((await stream.next()).value.event, "test");
    await stream.return();
    assert.equal(calls, 1);
  }
});

test("a buffered chat keeps each guest's cookie and original signed job ID for every poll", async () => {
  const jobs = new Map();
  const fetch = async (target, init) => {
    const url = new URL(target);
    const headers = new Headers(init.headers);
    assert.equal(url.pathname, "/api/dee/studio-chat/");
    if (init.method === "POST") {
      assert.equal(headers.get("cookie"), null);
      assert.equal(headers.get("origin"), "https://defiance.so");
      assert.equal(url.searchParams.get("stream"), "1");
      assert.match(headers.get("accept"), /text\/event-stream/);
      const id = String(jobs.size + 1);
      const jobId = id + "." + id.repeat(64);
      const cookie = "dee_quant_guest=guest" + id;
      jobs.set(jobId, { cookie, polls: 0 });
      return Response.json({ jobId }, {
        status: 202,
        headers: { "Set-Cookie": cookie + "; Path=/api/dee/studio-chat; HttpOnly; Secure; SameSite=Strict" },
      });
    }
    assert.equal(init.method, "GET");
    const job = jobs.get(url.searchParams.get("jobId"));
    assert.ok(job, "each poll must send the original signed ID");
    assert.equal(headers.get("cookie"), job.cookie);
    job.polls++;
    return Response.json({ jobId: "unsigned-pod-id", status: job.polls === 1 ? "running" : "done" });
  };

  const start = async () => {
    const chunks = [];
    for await (const chunk of streamStudioChat({ prompt: "Compare two signals", fetch })) chunks.push(chunk);
    assert.equal(chunks.length, 1);
    return chunks[0];
  };
  const first = await start();
  const second = await start();
  assert.notEqual(first.data.jobId, second.data.jobId);
  assert.equal((await first.poll()).status, "running");
  assert.equal((await second.poll()).status, "running");
  assert.equal((await first.poll()).status, "done");
  assert.equal((await second.poll()).status, "done");
});

test("a caller-provided Studio client shares credentials and cookies with the chat helper", async () => {
  const signal = new AbortController().signal;
  const jobId = "research." + "a".repeat(64);
  const client = new DefianceClient({
    studioUrl: "https://studio.example",
    origin: "https://app.example",
    walletSession: () => "test-session",
    fetch: async (target, init) => {
      const url = new URL(target);
      const headers = new Headers(init.headers);
      assert.equal(url.origin, "https://studio.example");
      assert.equal(headers.get("origin"), "https://app.example");
      assert.equal(headers.get("authorization"), "Bearer test-session");
      assert.equal(init.signal, signal);
      if (init.method === "POST") {
        assert.equal(url.search, "");
        assert.equal(headers.get("accept"), "application/json");
        assert.deepEqual(JSON.parse(init.body), { prompt: "Review", graph: { nodes: [] } });
        return Response.json({ jobId }, { headers: { "Set-Cookie": "dee_quant_guest=test; Path=/api/dee/studio-chat; Secure" } });
      }
      assert.equal(headers.get("cookie"), "dee_quant_guest=test");
      assert.equal(url.searchParams.get("jobId"), jobId);
      return Response.json({ status: "done" });
    },
  });
  for await (const chunk of streamStudioChat({ client, prompt: "Review", graph: { nodes: [] }, stream: false, signal })) {
    assert.equal((await chunk.poll(signal)).status, "done");
    assert.equal((await client.studio.getResearch(chunk.data.jobId, signal)).status, "done");
  }
});

test("Studio chat start still surfaces the stream HTTP error with its exact response text", async () => {
  const body = '{ "code": "ai_limit" }';
  const fetch = async () => new Response(body, { status: 429, headers: { "Retry-After": "2" } });
  await assert.rejects(streamStudioChat({ prompt: "Review", fetch }).next(), error =>
    error instanceof StreamHttpError && error.status === 429 && error.retryAfter === "2" && error.body === body);
});

test("FlowBuilder builds valid FlowGraph and validates catalog count", () => {
  assert.equal(FLOW_CATALOG_NODES.length, 39);
  const catalogTypes = new Set(FLOW_CATALOG_NODES.map(n => n.type));
  assert.ok(catalogTypes.has("data-flow-feed"));
  assert.ok(catalogTypes.has("data-meteora-dlmm"));
  const flow = new FlowBuilder("flow-btc-test", "BTC Trend Test")
    .market("btc")
    .node("n-data", "data-btc-candles", { asset: "BTC", interval: "1h", lookback: "3m" })
    .node("n-act", "act-buy", { side: "buy", venue: "auto", orderType: "market", asset: "BTC", sizePct: 25 })
    .connect("n-data", "n-act", { label: "BTC 1h" })
    .build();

  assert.equal(flow.homeMarket, "BTC");
  assert.equal("researchStudy" in flow, false);
  assert.deepEqual(validateFlowGraph(flow), []);
  assert.ok(validateFlowGraph({ ...flow, edges: [{ id: "bad", from: "n-data", fromPort: "out", to: "missing", toPort: "in" }] }).length > 0);

  const studyFlow = new FlowBuilder("flow-study", "Param Study")
    .researchStudy("parameters")
    .node("n-flow", "data-flow-feed", { feed: "exchange_flows" })
    .node("n-act", "act-buy", { side: "buy", asset: "BTC", sizePct: 10 })
    .connect("n-flow", "n-act")
    .build();
  assert.equal(studyFlow.researchStudy, "parameters");
  assert.deepEqual(validateFlowGraph(studyFlow), []);
});

test("streamStudioChat forwards optional threadId only when set", async () => {
  const bodies = [];
  const fetch = async (_target, init) => {
    bodies.push(JSON.parse(init.body));
    return Response.json({ jobId: "t." + "b".repeat(64) }, { status: 202 });
  };
  for await (const _ of streamStudioChat({ prompt: "Turn 1", threadId: "thread_01.alpha", stream: false, fetch })) {
    // drained
  }
  assert.deepEqual(bodies, [{ prompt: "Turn 1", threadId: "thread_01.alpha" }]);
});

test("edits to graph inputs and previously built graphs cannot affect sibling builds", () => {
  const params = { sizeUsd: 10 };
  const builder = new FlowBuilder("sizing", "Sizing").market("BTC")
    .reference({ id: "ref", kind: "attention", name: "Reference" })
    .node("size", "risk-size", params).node("order", "act-buy", {}).connect("size", "order");
  const original = builder.build();
  const edited = builder.build();
  params.sizeUsd = 40;
  edited.nodes[0].params.sizeUsd = 200;
  edited.nodes[1].x = 999;
  edited.edges[0].fromPort = "edited";
  edited.references[0].name = "edited";
  edited.markets[0].asset = "ETH";
  assert.equal(original.nodes[0].params.sizeUsd, 10);
  assert.equal(original.edges[0].fromPort, "out");
  assert.equal(original.references[0].name, "Reference");
  assert.equal(original.markets[0].asset, "BTC");
  assert.deepEqual(original, builder.build());
});
