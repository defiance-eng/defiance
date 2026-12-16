# Defiance SDK for TypeScript

Discover markets on the Defiance venue and build, backtest and deploy strategies in Defiance AI Studio. Public reads work without credentials.

## Install from source

Use Node.js 20 or later. From the `typescript` directory, install the locked dependencies, run the tests and build the package archive.

```sh
npm ci
npm test
npm pack
```

Install that archive in your application.

```sh
npm install /path/to/defiance-sdk-0.1.1.tgz
```

## Read markets

```ts
import { DefianceClient } from "defiance-sdk";

const client = new DefianceClient();
const page = await client.markets.list({ limit: 5 });
for (const market of page.items) console.log(market.id, market.name);

const pairs = await client.studio.flowMarkets();
for (const pair of pairs) console.log(pair.asset, pair.feedSymbol);
```

Keep the original market filters and page size when passing the opaque `nextCursor` to your next request. For Studio’s attention or views references, `flowMarkets({ kind: "views" })` returns `items` and a nullable `next`.

## Run a Studio backtest

Use the same client and job ID for polling. Node keeps a client-local cookie jar for guest research. Create a separate client for each person in a server application.

```ts
import { DefianceClient } from "defiance-sdk";

const client = new DefianceClient();
const signal = AbortSignal.timeout(120_000);
const id = crypto.randomUUID();
let job = await client.studio.backtest({
  id,
  prompt: "Backtest buying ETH after a 5% daily drop and holding for seven days.",
}, signal);

while (job.status === "queued") {
  await new Promise(resolve => setTimeout(resolve, 1500));
  job = await client.studio.getBacktest(id, signal);
}
if (job.status === "done") console.log(job.result?.reply, job.result?.report?.return_pct);
else console.error("Backtest failed", job.result?.reply);
```

For a saved flow, send `{ id, flow }` in place of the prompt. `client.studio.runBacktest({ prompt })` runs the same loop in one call: it starts the job, polls while it is queued and returns the last job it read.

Studio matches a prompt by keyword to one of four fixed rule families and runs that; `job.result.report.rule` states what was tested. For any other strategy, send a FlowGraph.

### Before you trust a result

- **Copies of templates.** While a flow carries `templateId`, Studio may answer with the template's stored report and ignore your edits. Send `withoutTemplateId(flow)` when you changed anything, and check `isStoredTemplateReport(flow, job.result?.report)`.
- **Graph checks.** `validateFlowGraph(flow, { checkNodeTypes: true })` also lists node types this SDK's catalog doesn't know. Studio may know newer types, so treat that as a warning.
- **Costs and coverage.** Set a realistic `feeBps` on each order: Hyperliquid charged 4.5 bps per fill on a test trade. Compare the report's `from` and `through` with the window you asked for, because Studio shortens it to the data it has.

## Custom dataframe backtesting and charts

Run a strictly causal local backtest on any pair with your own OHLCV rows, columnar dataframe, or CSV string, and export Defiance Quiet Ledger `16:9` / `4:5` SVG/PNG share cards and interactive HTML reports.

```ts
import { writeFileSync } from "node:fs";
import { backtestDataframe } from "defiance-sdk";

const res = backtestDataframe(rows, {
  pair: "NVDA",
  name: "NVDA Custom Factor",
  feeBps: 5,
  strategy: (bar, ctx) => {
    const score = Number(bar.features.score ?? 0);
    if (!ctx.position && score > 1.0) return { side: "long", reason: "Score breakout" };
    if (ctx.position && score < -0.5) return { side: "close", reason: "Score fade" };
    return null;
  },
});

writeFileSync("card-16x9.svg", res.toSvg({ format: "16:9", theme: "dark" }));
writeFileSync("card-4x5.svg", res.toSvg({ format: "4:5", theme: "paper" }));
writeFileSync("report.html", res.toHtml({ theme: "dark" }));
```

You can also pass `signalColumn` or `rule` instead of a callback. In browsers, `await res.toPngBlob({ format: "16:9" })` renders a 2x retina PNG (`2400x1350` or `1440x1800`).

For perps, set `leverage` or supply `leverageColumn` on the signal row. Use `makerFeeBps` and `takerFeeBps` for separate rates. Funding defaults to zero. Supply `fundingRateBps` per interval or `fundingRateColumn` on UTC settlement rows, plus `fundingIntervalHours` and optionally `fundingPriceColumn`. A carried position pays before a next-open exit.

Use `{ side: "reduce", pctOfInitial: 30 }` twice to leave 40% open. `pct` refers to the remaining amount. `stats.winRate` and `stats.winRatePct` are identical percentages per exit fill. `stats.positionWinRatePct` groups exits by position. All three are `null` without trades.

## Errors

A refused request throws `DefianceApiError` with `status`, `body`, `retryAfter`, and:

- `code` and `reason`: the reply's own explanation, which Studio sends on refusals since Dec 10, 2026. It is also in `message`.
- `hint`: what to do when the reply doesn't say, such as an expired session, a guest allowance used up, a rate limit, or a refusal without a reason.
- `retryAfterMs`: how long to wait, from `Retry-After`.

Nothing is retried automatically. Reuse the same job, intent or preview ID when you recover.

## Live actions

`checkLiveAction(params)` lists what is wrong with the fields of a live action before you send it for a preview. `liveActionBody(params)` returns them, or throws a `RangeError` naming every problem. The fields people get wrong:

| Action | Watch for |
| --- | --- |
| `execute_live` | `side` is `"buy"` or `"sell"` |
| `close_position` | `side` is the open position, `"long"` or `"short"`; omit `closeFraction` for a full close |
| `cancel_live` | `instrument` and `orderId` are both required; `orderId` is a string |
| `route_agent_capital` | `amountUnits` is USDC with 6 decimals as an integer string: `parseUsdcUnits(12)` gives `"12000000"` |

Studio still previews every action, and the account holder approves the preview before anything moves.

## Read a Studio research chat

`streamStudioChat` yields events when Studio streams the response. A buffered host returns a JSON job. Call the job's `poll()` to read its current status. Each poll uses the original signed job ID and the guest cookie or wallet session from the start request.

```ts
import { DefianceClient, streamStudioChat } from "defiance-sdk";

const client = new DefianceClient();
const signal = AbortSignal.timeout(120_000);
for await (const part of streamStudioChat({ client, prompt: "Compare two BTC momentum signals", signal })) {
  if (part.kind === "sse") console.log(part.event.data);
  else if (part.poll) console.log(await part.poll(signal));
}
```

Call `poll()` again for later updates. It also works when you omit `client`. If you supply a client, you can call `client.studio.getResearch(jobId)` with the signed ID from the start response.

## Saved strategies

`client.strategies` works in the account's strategy workspace (`createDraft`, `chatEdit`, `runBacktest`, `replayStatus`, `waitForReplay`, `compareVersions`, `reportHtml`) and keeps finished backtests (`saveTested`, `listTested`, `readTested`, `deleteTested`). It needs a wallet session.

```ts
const { strategy } = await client.strategies.createDraft("Buy ETH after a 6% drop in daily closes and hold for 5 days.");
await client.strategies.runBacktest({ strategyId: strategy.id, prompt: "Backtest the last year" });
const replay = await client.strategies.waitForReplay(strategy.id, strategy.activeVersion);
console.log(replay.status, replay.report ?? replay.detail);
```

The replay behind saved strategies runs dip rules on daily closes; for any other rule it ends `done` without a report and `detail` says why. Backtest other strategies as a FlowGraph with `client.studio.runBacktest({ flow })`. A prompt containing "publish" publishes a marketplace listing.

## Talk to Dee

`client.dee` covers Dee, the autotrade agent: `state()`, `runs()`, `runTrades(id)`, `runEvents(id)`, `markets()`, `chat(...)`, `replay(plan)` and `command(...)`. It needs a wallet session for an account Dee is open to.

```ts
const answer = await client.dee.chat({ text: "Set up a balanced plan on Bitcoin with 25 dollars." });
console.log(answer.reply);
if (answer.plan) console.log(await client.dee.replay(answer.plan));
```

`chat` sends the account's Dee state and the markets Dee can trade along with the message, as defiance.so does. A plan, size or control in the answer is a proposal: nothing changes until `client.dee.command(...)` sends it. `start` begins a run with real funds, so show the plan to the account holder first, and reuse the command's `id` when you retry or read its status.

## Authenticate a wallet

Pass the wallet address to `auth.challenge`. Show the message and ask the connected wallet to sign those exact bytes as an EIP-191 message. Pass its signature to `auth.verify`. An integrator supplies the signing UI.

```ts
import { DefianceClient } from "defiance-sdk";

export async function openSession(address: string, signMessage: (message: string) => Promise<string>) {
  const client = new DefianceClient();
  const challenge = await client.auth.challenge(address);
  const signature = await signMessage(challenge.message);
  return client.auth.verify(address, challenge.nonce, signature);
}
```

An authenticated client takes a session token or a callback that supplies the current token. Supply the same allowed origin you used at sign-in. In a browser, Defiance checks the actual page origin. The site’s browser-session handle requires its matching HttpOnly cookie and belongs to the site relay. Use a direct core wallet session with the core API.

```ts
const authenticated = new DefianceClient({
  origin: "https://defiance.so",
  walletSession: () => process.env.DEFIANCE_BEARER_TOKEN,
});
const account = await authenticated.core.request("GET", "/v1/account");
```

To open and renew sessions with a viem account, adapt its `signMessage` callback. The session manager signs on first use, reuses the token and requests a fresh signature shortly before expiry. Concurrent calls share a single sign-in.

```ts
import type { LocalAccount } from "viem";
import { createWalletSessionManager, DefianceClient } from "defiance-sdk";

export function clientForAccount(account: LocalAccount) {
  const origin = "https://defiance.so";
  const walletSession = createWalletSessionManager({
    address: account.address,
    signMessage: message => account.signMessage({ message }),
  }, { origin });
  return new DefianceClient({ origin, walletSession });
}
```

Each credential goes only to operations that declare its scheme. The Studio cash-move relay takes a distinct Privy user access token and an already authorized batch. Issuing a wallet session alone cannot authorize that move.

## Use the full API reference

`client.core.request` and `client.studio.request` accept method and path literals from the two public OpenAPI specifications. The TypeScript compiler checks path, query and JSON body parameters. Calls decode JSON responses, HTML reports, SSE streams and empty responses based on the returned status and media type. Use `requestRaw` when you need response headers.

```ts
const first = page.items.at(0);
if (first) {
  const market = await client.core.request("GET", "/v1/markets/{id}", { path: { id: first.id } });
  console.log(market);
}
const stats = await client.studio.request("GET", "/api/dee/vault-stats/");
```

Supply an `AbortSignal` to cancel a call. HTTP failures throw `DefianceApiError` with `status`, `body` and `retryAfter`. Transport errors and aborts propagate from Fetch. The transport sends each call once. After an interrupted submission, use the existing intent, confirmation or job ID to check what happened.

When Studio returns `confirmation`, show its `summary` and `expires` to the account holder. A separate call to the strategy action `confirm_live` with the original `previewId` submits the approved terms. Core trading uses the quote’s signed payload and its own intent lifecycle.

## Development

The generated TypeScript interfaces and runtime route table ship with the source tree. To refresh them from a matching API reference, run `npm run generate -- /path/to/api-reference`. The default looks for the sibling `defiance-api-doc/api-reference` directory. Run `npm test` after generation.
