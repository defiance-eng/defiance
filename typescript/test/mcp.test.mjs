import assert from "node:assert/strict";
import test from "node:test";
import { DefianceApiError, DefianceClient, MCP_URL } from "../dist/index.js";

test("client.mcp lists tools, calls any MCP tool over JSON or SSE, forwards walletSession, and maps errors", async () => {
  const seen = [];
  const token = "0x" + "cd".repeat(32);

  const mockFetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    const headers = new Headers(init?.headers);
    const body = JSON.parse(String(init?.body ?? "{}"));
    seen.push({ url, auth: headers.get("authorization"), body });

    if (body.method === "tools/list") {
      return new Response(JSON.stringify({
        jsonrpc: "2.0",
        id: body.id,
        result: {
          tools: [{ name: "defiance_studio_flow_markets", title: "List Studio Markets" }],
        },
      }), { status: 200, headers: { "content-type": "application/json" } });
    }

    if (body.method === "tools/call" && body.params.name === "defiance_studio_flow_markets") {
      return new Response(JSON.stringify({
        jsonrpc: "2.0",
        id: body.id,
        result: {
          content: [{ type: "text", text: JSON.stringify([{ asset: "ETH" }]) }],
        },
      }), { status: 200, headers: { "content-type": "application/json" } });
    }

    if (body.method === "tools/call" && body.params.name === "defiance_core_account") {
      const payload = JSON.stringify({
        jsonrpc: "2.0",
        id: body.id,
        result: {
          structuredContent: { ok: true, args: body.params.arguments },
          content: [{ type: "text", text: "{\"ok\":true}" }],
        },
      });
      return new Response(`event: message\ndata: ${payload}\n\n`, {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      });
    }

    if (body.method === "tools/call" && body.params.name === "fail_tool") {
      return new Response(JSON.stringify({
        jsonrpc: "2.0",
        id: body.id,
        result: {
          isError: true,
          content: [{ type: "text", text: "{\"error\":\"bad ticker\"}" }],
        },
      }), { status: 200, headers: { "content-type": "application/json" } });
    }

    if (body.method === "tools/call" && body.params.name === "rpc_unauth") {
      return new Response(JSON.stringify({
        jsonrpc: "2.0",
        id: body.id,
        error: { code: -32001, message: "Invalid Bearer token" },
      }), { status: 200, headers: { "content-type": "application/json" } });
    }

    return new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
      status: 429,
      headers: { "content-type": "application/json", "retry-after": "5" },
    });
  };

  const client = new DefianceClient({
    walletSession: token,
    privyAccessToken: "privy-must-not-leak",
    fetch: mockFetch,
  });

  assert.equal(client.mcp.endpoint, MCP_URL);

  const tools = await client.mcp.listTools();
  assert.equal(tools.length, 1);
  assert.equal(tools[0].name, "defiance_studio_flow_markets");

  const markets = await client.mcp.call("defiance_studio_flow_markets");
  assert.deepEqual(markets, [{ asset: "ETH" }]);

  const raw = await client.mcp.callRaw("defiance_core_account", { includePositions: true });
  assert.equal(raw.isError, false);
  assert.deepEqual(raw.data, { ok: true, args: { includePositions: true } });

  await assert.rejects(
    () => client.mcp.call("fail_tool"),
    err => err instanceof DefianceApiError && err.status === 400 && err.reason === "bad ticker",
  );

  await assert.rejects(
    () => client.mcp.call("rpc_unauth"),
    err => err instanceof DefianceApiError && err.status === 401,
  );

  await assert.rejects(
    () => client.mcp.call("rate_limited"),
    err => err instanceof DefianceApiError && err.status === 429 && err.retryAfterMs === 5000,
  );

  assert.equal(seen[0].url, MCP_URL);
  assert.equal(seen[0].auth, `Bearer ${token}`);

  assert.throws(() => new DefianceClient({ mcpUrl: "http://example.com/mcp" }), TypeError);
});
