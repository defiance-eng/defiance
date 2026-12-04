"""Guest AI Studio backtest example with UUID polling and FlowBuilder."""
from __future__ import annotations

import time
import uuid

from defiance_sdk import DefianceClient


def main() -> None:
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
            print(result.get("reply", ""))
            report = result.get("report")
            if report:
                print(
                    f"Window: {report.get('from')} -> {report.get('through')} | "
                    f"Return: {report.get('return_pct')}% | "
                    f"Max DD: {report.get('max_drawdown_pct')}% | "
                    f"Data hash: {report.get('data_hash')}"
                )
        else:
            print("Backtest failed:", (job.get("result") or {}).get("reply"))


if __name__ == "__main__":
    main()
