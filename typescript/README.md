# Defiance for TypeScript

Backtest custom data locally, export SVG or HTML charts, pull live Defiance feeds, and trade from Node.js or the browser.

## Install

Requires Node.js 20 or later. Published on [npm](https://www.npmjs.com/package/defiance-sdk).

```sh
npm install defiance-sdk
```

## Backtest custom data

Pass any OHLCV rows, columnar dataframe, or CSV with a plain-English prompt, a `signalColumn`, or a callback. Simulates perpetual leverage, isolated liquidation, 8-hour funding, maker and taker fees, partial exits, and trailing or ATR stops.

```ts
import { writeFileSync } from "node:fs";
import { backtestDataframe } from "defiance-sdk";

const res = backtestDataframe(rows, {
  pair: "SOL-PERP",
  prompt: "Long 10x when score > 1.0, scale out 30% at +3% move stop to breakeven, 30% at +6%, trail by 2%, 1 bps 8h funding",
});

console.log(res.stats.returnPct, res.stats.winRate);
writeFileSync("card.svg", res.toSvg({ format: "16:9", theme: "dark" }));
writeFileSync("report.html", res.toHtml({ theme: "dark" }));
```

## Run live

Public market reads and cloud backtests work without sign-in. Attach a wallet session with `auth.challenge` and `auth.verify` (or `createWalletSessionManager`) to manage saved strategies and execute live orders.

```ts
import { DefianceClient } from "defiance-sdk";

const client = new DefianceClient();
const job = await client.studio.runBacktest({
  prompt: "Buy ETH after a 5% daily drop and hold for 7 days.",
});
console.log(job.result?.report?.return_pct, job.result?.report?.max_drawdown_pct);

// Or call any Defiance MCP tool directly
const markets = await client.mcp.call("defiance_studio_flow_markets");
```

## Docs

Full reference and examples live at [docs.defiance.so/framework/typescript](https://docs.defiance.so/framework/typescript) and [docs.defiance.so/framework/dataframe-backtesting](https://docs.defiance.so/framework/dataframe-backtesting).
