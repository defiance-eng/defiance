# Defiance SDK

TypeScript and Python SDKs for **custom dataframe backtesting with Defiance Quiet Ledger charts** plus full access to Defiance AI Studio (`https://defiance.so`) and the Defiance Venue API (`https://api.defiance.so`).

| Client | Requirements | Start here |
| --- | --- | --- |
| TypeScript | Node.js 20+ or any browser | [TypeScript README](typescript/README.md) |
| Python | Python 3.11+ | [Python README](python/README.md) |
| Docs | Custom backtester & API guides | [docs.defiance.so/sdk/dataframe-backtesting](https://docs.defiance.so/sdk/dataframe-backtesting) |

## Local custom dataframe backtesting & charts (zero dependencies)

Bring any OHLCV + custom feature dataframe (rows, columnar dict/object, CSV, pandas, or Polars), pass a buy/sell callback, signal column, or rule, and get causal `next_open` backtest metrics with perpetual leverage (`leverage` / `leverageColumn` plus isolated liquidation), partial exits (`side: "reduce"` and `takeProfitTargets`), dynamic trailing/breakeven/ATR stops, perpetual funding costs, maker/taker fee tiers, plus Defiance's `16:9` / `4:5` SVG/PNG equity-curve share cards and standalone interactive HTML candlestick reports.

### TypeScript

```ts
import { writeFileSync } from "node:fs";
import { backtestDataframe } from "defiance-sdk";

const res = backtestDataframe(rows, {
  pair: "SOL-PERP",
  name: "SOL Perp Breakout",
  leverage: 10,                // or leverageColumn: "lev" per trade
  makerFeeBps: 2,
  takerFeeBps: 4,
  fundingRateBps: 1,           // or fundingRateColumn: "funding_rate"
  fundingIntervalHours: 8,
  trailingStopPct: 2.5,
  breakevenTriggerPct: 3,
  takeProfitTargets: [
    { profitPct: 3, closePct: 30, ofInitial: true, moveStopToBreakeven: true },
    { profitPct: 6, closePct: 30, ofInitial: true },
  ],
  strategy: (bar, ctx) => {
    if (!ctx.position && Number(bar.features.signal) > 0) {
      return { side: "long", orderType: "limit", reason: "Breakout" };
    }
    if (ctx.position && ctx.priceMovePct >= 4 && ctx.position.partialExitsCount === 0) {
      return { side: "reduce", pct: 30, moveStopToBreakeven: true, reason: "TP1 hit" };
    }
    return null;
  },
});

console.log(res.stats.returnPct, res.stats.winRate, res.stats.totalFundingUsd);
writeFileSync("card-16x9.svg", res.toSvg({ format: "16:9", theme: "dark" }));
writeFileSync("card-4x5.svg", res.toSvg({ format: "4:5", theme: "paper" }));
writeFileSync("report.html", res.toHtml({ theme: "dark" }));
```

### Python

```python
from defiance_sdk import backtest_dataframe

res = backtest_dataframe(
    df,  # pandas/Polars DataFrame, list[dict], columnar dict, or CSV
    pair="SOL-PERP",
    name="SOL Perp Breakout",
    leverage=10,                 # or leverage_column="lev"
    maker_fee_bps=2,
    taker_fee_bps=4,
    funding_rate_bps=1,          # or funding_rate_column="funding_rate"
    funding_interval_hours=8,
    trailing_stop_pct=2.5,
    breakeven_trigger_pct=3,
    take_profit_targets=[
        {"profit_pct": 3, "close_pct": 30, "of_initial": True, "move_stop_to_breakeven": True},
        {"profit_pct": 6, "close_pct": 30, "of_initial": True},
    ],
    signal_column="signal",
)
print(res.stats.return_pct, res.stats.win_rate, res.stats.total_funding_usd)
res.save_svg("card-16x9.svg", format="16:9", theme="dark")
res.save_svg("card-4x5.svg", format="4:5", theme="paper")
res.save_html("report.html", theme="dark")
```

## Hosted Studio & Venue API

The venue API uses `https://api.defiance.so`. AI Studio uses `https://defiance.so`. The clients keep these hosts separate. A public market or strategy lookup needs no login. Account operations use a wallet session tied to the origin that issued it.

Venue amounts use decimal integer strings in six-decimal USDC units (for example, `"1000000"` is one USDC). Studio fields such as `budgetUsd` are dollar amounts. Read the live deployment from `GET /v1/config` before signing a transaction.
