# Defiance SDK

TypeScript and Python SDKs for **custom dataframe backtesting with Defiance Quiet Ledger charts** plus full access to Defiance AI Studio (`https://defiance.so`) and the Defiance Venue API (`https://api.defiance.so`).

| Client | Requirements | Start here |
| --- | --- | --- |
| TypeScript | Node.js 20+ or any browser | [TypeScript README](typescript/README.md) |
| Python | Python 3.11+ | [Python README](python/README.md) |
| Docs | Custom backtester & API guides | [docs.defiance.so/sdk/dataframe-backtesting](https://docs.defiance.so/sdk/dataframe-backtesting) |

## Local custom dataframe backtesting & charts (zero dependencies)

Bring any OHLCV + custom feature dataframe (rows, columnar dict/object, CSV, pandas, or Polars), pass a buy/sell callback, signal column, or rule, and get strictly causal `next_open` backtest metrics plus Defiance's `16:9` / `4:5` SVG/PNG equity-curve share cards and standalone interactive HTML candlestick reports.

### TypeScript

```ts
import { writeFileSync } from "node:fs";
import { backtestDataframe } from "defiance-sdk";

const res = backtestDataframe(rows, {
  pair: "NVDA",
  name: "NVDA Custom Factor",
  feeBps: 5,
  signalColumn: "signal", // or pass strategy(bar, ctx) or rule
});

console.log(res.stats.returnPct, res.stats.sharpe, res.stats.maxDrawdownPct);
writeFileSync("card-16x9.svg", res.toSvg({ format: "16:9", theme: "dark" }));
writeFileSync("card-4x5.svg", res.toSvg({ format: "4:5", theme: "paper" }));
writeFileSync("report.html", res.toHtml({ theme: "dark" }));
```

### Python

```python
from defiance_sdk import backtest_dataframe

res = backtest_dataframe(
    df,  # pandas/Polars DataFrame, list[dict], columnar dict, or CSV
    pair="NVDA",
    name="NVDA Custom Factor",
    fee_bps=5,
    signal_column="signal",  # or pass strategy=fn or rule={...}
)
res.save_svg("card-16x9.svg", format="16:9", theme="dark")
res.save_svg("card-4x5.svg", format="4:5", theme="paper")
res.save_html("report.html", theme="dark")
```

## Hosted Studio & Venue API

The venue API uses `https://api.defiance.so`. AI Studio uses `https://defiance.so`. The clients keep these hosts separate. A public market or strategy lookup needs no login. Account operations use a wallet session tied to the origin that issued it.

Venue amounts use decimal integer strings in six-decimal USDC units (for example, `"1000000"` is one USDC). Studio fields such as `budgetUsd` are dollar amounts. Read the live deployment from `GET /v1/config` before signing a transaction.
