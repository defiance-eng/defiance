# Defiance SDK for Python

Discover markets on the Defiance venue and build, backtest, and deploy strategies in Defiance AI Studio. Both synchronous (`DefianceClient`) and asynchronous (`AsyncDefianceClient`) clients are included. Public reads work without credentials.

## Install from source

Requires Python 3.11 or later. From the `python` directory, build and test the package with `uv` (or standard `pip`):

```sh
uv venv
uv pip install -e ".[dev]"
uv run pytest
uv build
```

Install the built wheel in your application (add `[signing]` for local EIP-191 / EIP-712 signing via `eth-account`):

```sh
pip install /path/to/defiance_sdk-0.1.1-py3-none-any.whl
# With local wallet & EIP-712 signing helpers:
pip install "/path/to/defiance_sdk-0.1.1-py3-none-any.whl[signing]"
```

## Read markets

```python
from defiance_sdk import DefianceClient

with DefianceClient() as client:
    page = client.markets.list({"limit": 5})
    for market in page["items"]:
        print(market["id"], market["name"])

    pairs = client.studio.flow_markets()
    for pair in pairs:
        print(pair["asset"], pair["feedSymbol"])
```

Keep the original market filters and page size when passing the opaque `nextCursor` to your next request. For Studio's attention or views references, `client.studio.flow_markets(kind="views")` returns `items` and a nullable `next`.

## Run a Studio backtest

Use the same client and UUID for polling. Each client maintains an isolated in-memory, host-only, path-scoped cookie store for guest research. Create a separate client per user in multi-user server applications.

```python
import time
import uuid
from defiance_sdk import DefianceClient

job_id = str(uuid.uuid4())
with DefianceClient() as client:
    job = client.studio.backtest(
        {
            "id": job_id,
            "prompt": "Backtest buying ETH after a 5% daily drop and holding for seven days.",
        },
        timeout=120.0,
    )
    while job.get("status") == "queued":
        time.sleep(1.5)
        job = client.studio.get_backtest(job_id, timeout=120.0)

    if job.get("status") == "done":
        result = job.get("result") or {}
        print(result.get("reply"), (result.get("report") or {}).get("return_pct"))
    else:
        print("Backtest failed:", (job.get("result") or {}).get("reply"))
```

`client.studio.run_backtest({"prompt": ...})` runs the same loop in one call: it starts the job, polls while it is queued and returns the last job it read.

Studio matches a prompt by keyword to one of four fixed rule families and runs that; `job["result"]["report"]["rule"]` states what was tested. For any other strategy, send a FlowGraph.

For a structured FlowGraph, construct it with `FlowBuilder` and send `{"id": job_id, "flow": graph}` instead of `prompt`. Quant research chat uses a separate protocol: start with `POST /api/dee/studio-chat/` (or `client.stream_studio_chat(body)` to handle both immediate SSE and buffered JSON job responses), then poll the server-issued `jobId` with `client.studio.get_research(job_id)`.

### Before you trust a result

- **Copies of templates.** While a flow carries `templateId`, Studio may answer with the template's stored report and ignore your edits. Send `without_template_id(flow)` when you changed anything, and check `is_stored_template_report(flow, job["result"]["report"])`.
- **Graph checks.** `validate_flow_graph(flow, check_node_types=True)` also lists node types this SDK's catalog doesn't know. Studio may know newer types, so treat that as a warning.
- **Costs and coverage.** Set a realistic `feeBps` on each order: Hyperliquid charged 4.5 bps per fill on a test trade. Compare the report's `from` and `through` with the window you asked for, because Studio shortens it to the data it has.

## Custom dataframe backtesting and charts

Backtest any custom pair locally using a pandas DataFrame, Polars DataFrame, list of dicts, columnar dict, or CSV string, then save Defiance Quiet Ledger `16:9` / `4:5` SVG share cards and standalone interactive HTML reports.

```python
from defiance_sdk import backtest_dataframe

res = backtest_dataframe(
    df,
    pair="NVDA",
    name="NVDA Custom Factor",
    fee_bps=5,
    signal_column="signal",  # or pass strategy=fn / rule={...}
)
res.save_svg("card-16x9.svg", format="16:9", theme="dark")
res.save_svg("card-4x5.svg", format="4:5", theme="paper")
res.save_html("report.html", theme="dark")
```

For perps, set `leverage` or supply `leverage_column` on the signal row. Use `maker_fee_bps` and `taker_fee_bps` for separate rates. Funding defaults to zero. Supply `funding_rate_bps` per interval or `funding_rate_column` on UTC settlement rows, plus `funding_interval_hours` and optionally `funding_price_column`. A carried position pays before a next-open exit.

Use `{"side": "reduce", "pct_of_initial": 30}` twice to leave 40% open. `pct` refers to the remaining amount. `stats.win_rate` and `stats.win_rate_pct` are identical percentages per exit fill. `stats.position_win_rate_pct` groups exits by position. All three are `None` without trades.

## Saved strategies

`client.strategies` works in the account's strategy workspace (`create_draft`, `chat_edit`, `run_backtest`, `replay_status`, `wait_for_replay`, `compare_versions`, `report_html`) and keeps finished backtests (`save_tested`, `list_tested`, `read_tested`, `delete_tested`), sync and async. It needs a wallet session.

```python
strategy = client.strategies.create_draft("Buy ETH after a 6% drop in daily closes and hold for 5 days.")["strategy"]
client.strategies.run_backtest(strategy_id=strategy["id"], prompt="Backtest the last year")
replay = client.strategies.wait_for_replay(strategy["id"], strategy["activeVersion"])
print(replay["status"], replay.get("report") or replay.get("detail"))
```

The replay behind saved strategies runs dip rules on daily closes; for any other rule it ends `done` without a report and `detail` says why. Backtest other strategies as a FlowGraph with `client.studio.run_backtest({"flow": flow})`. A prompt containing "publish" publishes a marketplace listing.

## Talk to Dee

`client.dee` covers Dee, the autotrade agent: `state()`, `runs()`, `run_trades(run_id)`, `run_events(run_id)`, `markets()`, `chat(text)`, `replay(plan)` and `command(command)`, sync and async. It needs a wallet session for an account Dee is open to.

```python
answer = client.dee.chat("Set up a balanced plan on Bitcoin with 25 dollars.")
print(answer["reply"])
if answer.get("plan"):
    print(client.dee.replay(answer["plan"]))
```

`chat` sends the account's Dee state and the markets Dee can trade along with the message, as defiance.so does. A plan, size or control in the answer is a proposal: nothing changes until `client.dee.command(...)` sends it. `start` begins a run with real funds, so show the plan to the account holder first, and reuse the command's `id` when you retry or read its status.

## Authenticate a wallet

Use `auth.challenge` and `auth.verify` with your wallet signer, or wrap an `eth-account` key with `WalletSessionManager` / `AsyncWalletSessionManager` for lazy sign-in and renewal before expiry:

```python
import os
from eth_account import Account
from defiance_sdk import (
    DefianceClient,
    WalletSessionManager,
    sign_wallet_challenge,
)

account = Account.from_key(os.environ["WALLET_PRIVATE_KEY"])
origin = "https://defiance.so"

with DefianceClient(origin=origin) as auth_client:
    session_mgr = WalletSessionManager(
        auth_client,
        account.address,
        lambda msg: sign_wallet_challenge(account, msg),
    )
    with DefianceClient(origin=origin, wallet_session=session_mgr) as client:
        snapshot = client.core.request("GET", "/v1/account")
        print(snapshot)
```

Each credential (`wallet_session`, `privy_access_token`, `privy_identity`) is attached only to operations in the generated OpenAPI route manifest that declare that scheme. Public operations never receive `Authorization`. Redirects (`3xx`) are never followed automatically.

## Sign Core EIP-712 payloads

Venue trades, closes, and margin changes require an EIP-712 signature from the trading wallet. Quotes and closes return `typedData` ready for `sign_typed_data` (which normalizes string integer fields for `eth-account`); margin previews return `betId`, the margin fields, and `digest`, so rebuild `Margin` with `build_house_margin_typed_data` (`id = preview["betId"]`) and verify its digest before signing:

```python
from defiance_sdk import parse_usdc_units, sign_typed_data

stake = parse_usdc_units("10.50")  # "10500000" (exact, never rounds)
quote = client.core.request("POST", "/v1/quotes", body={...})
signature = sign_typed_data(account, quote["typedData"])
```

## Real-time SSE streams & async usage

```python
import asyncio
from defiance_sdk import AsyncDefianceClient

async def main() -> None:
    async with AsyncDefianceClient(wallet_session="0x...") as client:
        async for event in client.stream_account():
            payload = event.json()
            if payload.get("type") == "snapshot":
                print(payload["data"]["account"]["available"])
                break

asyncio.run(main())
```

## Errors

A refused request throws `DefianceApiError` with `status`, `body`, `retry_after`, and:

- `code` and `reason`: the reply's own explanation, which Studio sends on refusals since Dec 10, 2026. It is also in `str(error)`.
- `hint`: what to do when the reply doesn't say, such as an expired session, a guest allowance used up, a rate limit, or a refusal without a reason.
- `retry_after_ms`: how long to wait, from `Retry-After`.

Nothing is retried automatically. Reuse the same job, intent or preview ID when you recover.

## Live actions

`check_live_action(params)` lists what is wrong with the fields of a live action before you send it for a preview. `live_action_body(params)` returns them, or throws a `ValueError` naming every problem. The fields people get wrong:

| Action | Watch for |
| --- | --- |
| `execute_live` | `side` is `"buy"` or `"sell"` |
| `close_position` | `side` is the open position, `"long"` or `"short"`; omit `closeFraction` for a full close |
| `cancel_live` | `instrument` and `orderId` are both required; `orderId` is a string |
| `route_agent_capital` | `amountUnits` is USDC with 6 decimals as an integer string: `parse_usdc_units(12)` gives `"12000000"` |

Studio still previews every action, and the account holder approves the preview before anything moves.

When Studio returns `confirmation`, show its `summary` and `expires` to the account holder before calling `POST /api/dee/strategies/` with `action="confirm_live"` and `previewId`.

## Development

To regenerate `src/defiance_sdk/routes.py` from the shared OpenAPI specifications in `defiance-api-doc/api-reference/`:

```sh
python3 -I scripts/generate_routes.py
uv run pytest
```
