# Defiance for Python

Backtest custom data locally, export SVG or HTML charts, pull live Defiance feeds, and trade from sync or async Python.

## Install

Requires Python 3.11 or later. Published on [PyPI](https://pypi.org/project/defiance-sdk/). Add `[signing]` for local wallet signing with `eth-account`.

```sh
pip install defiance-sdk
pip install "defiance-sdk[signing]"
```

## Backtest custom data

Pass a pandas DataFrame, Polars DataFrame, list of dicts, or CSV with a plain-English prompt, a `signal_column`, or a callback. Simulates perpetual leverage, isolated liquidation, 8-hour funding, maker and taker fees, partial exits, and trailing or ATR stops.

```python
from defiance_sdk import backtest_dataframe

res = backtest_dataframe(
    df,
    pair="SOL-PERP",
    prompt="Long 10x when score > 1.0, scale out 30% at +3% move stop to breakeven, 30% at +6%, trail by 2%, 1 bps 8h funding",
)

print(res.stats.return_pct, res.stats.win_rate)
res.save_svg("card.svg", format="16:9", theme="dark")
res.save_html("report.html", theme="dark")
```

## Run live

Public market reads and cloud backtests work without sign-in. Use `DefianceClient` or `AsyncDefianceClient` with a wallet session to manage saved strategies, stream SSE events, and execute live orders.

```python
from defiance_sdk import DefianceClient

with DefianceClient() as client:
    job = client.studio.run_backtest({
        "prompt": "Buy ETH after a 5% daily drop and hold for 7 days.",
    })
    print(job["result"]["report"]["return_pct"], job["result"]["report"]["max_drawdown_pct"])

    # Or call any Defiance MCP tool directly
    markets = client.mcp.call("defiance_studio_flow_markets")
```

## Docs

Full reference and examples live at [docs.defiance.so/framework/python](https://docs.defiance.so/framework/python) and [docs.defiance.so/framework/dataframe-backtesting](https://docs.defiance.so/framework/dataframe-backtesting).
