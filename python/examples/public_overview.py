"""Public read-only example: fetch HyperEVM config, venue markets, and Studio instruments."""
from __future__ import annotations

from defiance_sdk import DefianceClient


def main() -> None:
    with DefianceClient() as client:
        config = client.core.request("GET", "/v1/config")
        deployment = config.get("deployment") or {}
        print(f"Chain ID: {deployment.get('chainId')}, House: {deployment.get('house')}")

        markets = client.markets.list({"limit": 5})
        print(f"Venue markets ({len(markets.get('items', []))}):")
        for item in markets.get("items", []):
            print(f"  - {item.get('id')}: {item.get('name')}")

        pairs = client.studio.flow_markets()
        print(f"Studio candle markets ({len(pairs)}):")
        for pair in pairs[:5]:
            print(f"  - {pair.get('asset')} ({pair.get('feedSymbol')})")


if __name__ == "__main__":
    main()
