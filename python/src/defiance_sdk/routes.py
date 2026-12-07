"""Generated route security metadata from the public Defiance OpenAPI specs.

Regenerate with: python3 -I scripts/generate_routes.py
"""
from __future__ import annotations

ROUTES: dict[str, dict[str, dict[str, object]]] = {
  "core": {
    "GET /healthz": {
      "credential": None,
      "origin": False
    },
    "GET /v1/account": {
      "credential": "walletSession",
      "origin": True
    },
    "GET /v1/account/stream": {
      "credential": "walletSession",
      "origin": True
    },
    "GET /v1/accounts/{address}": {
      "credential": None,
      "origin": False
    },
    "GET /v1/accounts/{address}/payments": {
      "credential": None,
      "origin": False
    },
    "GET /v1/analytics/market-volume": {
      "credential": None,
      "origin": False
    },
    "GET /v1/analytics/quote-notionals": {
      "credential": None,
      "origin": False
    },
    "GET /v1/analytics/settlement-reasons": {
      "credential": None,
      "origin": False
    },
    "GET /v1/auth/wallet-session": {
      "credential": "walletSession",
      "origin": True
    },
    "GET /v1/bets/{id}": {
      "credential": None,
      "origin": False
    },
    "GET /v1/config": {
      "credential": None,
      "origin": False
    },
    "GET /v1/dee": {
      "credential": "walletSession",
      "origin": True
    },
    "GET /v1/dee/runs": {
      "credential": "walletSession",
      "origin": True
    },
    "GET /v1/dee/runs/{id}/events": {
      "credential": "walletSession",
      "origin": True
    },
    "GET /v1/dee/runs/{id}/trades": {
      "credential": "walletSession",
      "origin": True
    },
    "GET /v1/dee/stream": {
      "credential": "walletSession",
      "origin": True
    },
    "GET /v1/events": {
      "credential": None,
      "origin": False
    },
    "GET /v1/feed": {
      "credential": None,
      "origin": False
    },
    "GET /v1/games/mindshare/attention": {
      "credential": None,
      "origin": False
    },
    "GET /v1/games/mindshare/attention/history": {
      "credential": None,
      "origin": False
    },
    "GET /v1/games/mindshare/attention/posts": {
      "credential": None,
      "origin": False
    },
    "GET /v1/games/mindshare/board": {
      "credential": None,
      "origin": False
    },
    "GET /v1/games/mindshare/breakouts": {
      "credential": None,
      "origin": False
    },
    "GET /v1/games/mindshare/categories/{key}": {
      "credential": None,
      "origin": False
    },
    "GET /v1/games/mindshare/categories/{key}/history": {
      "credential": None,
      "origin": False
    },
    "GET /v1/games/mindshare/reach": {
      "credential": None,
      "origin": False
    },
    "GET /v1/games/mindshare/reach/history": {
      "credential": None,
      "origin": False
    },
    "GET /v1/games/mindshare/topics": {
      "credential": None,
      "origin": False
    },
    "GET /v1/house": {
      "credential": None,
      "origin": False
    },
    "GET /v1/indices": {
      "credential": None,
      "origin": False
    },
    "GET /v1/indices/{product}": {
      "credential": None,
      "origin": False
    },
    "GET /v1/indices/{product}/chart-history": {
      "credential": None,
      "origin": False
    },
    "GET /v1/indices/{product}/history": {
      "credential": None,
      "origin": False
    },
    "GET /v1/intents/{id}": {
      "credential": None,
      "origin": False
    },
    "GET /v1/markets": {
      "credential": None,
      "origin": False
    },
    "GET /v1/markets/categories": {
      "credential": None,
      "origin": False
    },
    "GET /v1/markets/{id}": {
      "credential": None,
      "origin": False
    },
    "GET /v1/posts/peeks": {
      "credential": None,
      "origin": False
    },
    "GET /v1/posts/{id}/forecasts": {
      "credential": None,
      "origin": False
    },
    "GET /v1/posts/{id}/outcomes": {
      "credential": None,
      "origin": False
    },
    "GET /v1/posts/{id}/peek": {
      "credential": None,
      "origin": False
    },
    "GET /v1/profiles/{id}/identity": {
      "credential": None,
      "origin": False
    },
    "GET /v1/quotes/{id}": {
      "credential": None,
      "origin": False
    },
    "GET /v1/rolling/positions/{id}": {
      "credential": "walletSession",
      "origin": True
    },
    "GET /v1/rounds": {
      "credential": None,
      "origin": False
    },
    "GET /v1/standings": {
      "credential": None,
      "origin": False
    },
    "GET /v1/traders/{id}": {
      "credential": None,
      "origin": False
    },
    "GET /v1/vault": {
      "credential": None,
      "origin": False
    },
    "GET /v1/vault/history": {
      "credential": None,
      "origin": False
    },
    "POST /v1/account/trading-risk": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /v1/auth/challenge": {
      "credential": None,
      "origin": True
    },
    "POST /v1/auth/logout": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /v1/auth/verify": {
      "credential": None,
      "origin": True
    },
    "POST /v1/dee/commands": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /v1/dee/replay": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /v1/intents": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /v1/positions/close": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /v1/positions/close-quotes": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /v1/positions/margin": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /v1/positions/margin-preview": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /v1/predictions/latest": {
      "credential": None,
      "origin": False
    },
    "POST /v1/probabilities": {
      "credential": None,
      "origin": False
    },
    "POST /v1/quotes": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /v1/quotes/capacity": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /v1/rolling/close": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /v1/rolling/close-quotes": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /v1/vault/quotes": {
      "credential": "walletSession",
      "origin": True
    }
  },
  "studio": {
    "DELETE /api/dee/custom-models/": {
      "credential": "walletSession",
      "origin": True
    },
    "GET /api/dee/allocation-policy/": {
      "credential": None,
      "origin": False
    },
    "GET /api/dee/alt-feed/": {
      "credential": "walletSession",
      "origin": False
    },
    "GET /api/dee/callouts-directory/": {
      "credential": None,
      "origin": False
    },
    "GET /api/dee/ct-accounts/": {
      "credential": None,
      "origin": False
    },
    "GET /api/dee/custom-models/": {
      "credential": "walletSession",
      "origin": False
    },
    "GET /api/dee/flow-markets/": {
      "credential": None,
      "origin": False
    },
    "GET /api/dee/live-monitor/": {
      "credential": "walletSession",
      "origin": False
    },
    "GET /api/dee/pm-registry/": {
      "credential": None,
      "origin": False
    },
    "GET /api/dee/poly-markets/": {
      "credential": None,
      "origin": False
    },
    "GET /api/dee/portfolio/": {
      "credential": "walletSession",
      "origin": False
    },
    "GET /api/dee/publish/": {
      "credential": None,
      "origin": False
    },
    "GET /api/dee/strategies/": {
      "credential": "walletSession",
      "origin": False
    },
    "GET /api/dee/strategies/report/": {
      "credential": "walletSession",
      "origin": False
    },
    "GET /api/dee/studio-chat/": {
      "credential": "walletSession",
      "origin": False
    },
    "GET /api/dee/vault-curve/": {
      "credential": None,
      "origin": False
    },
    "GET /api/dee/vault-stats/": {
      "credential": None,
      "origin": False
    },
    "GET /api/dee/workspace/": {
      "credential": "walletSession",
      "origin": False
    },
    "GET /api/perp-prices/": {
      "credential": None,
      "origin": False
    },
    "GET /api/strategy-card-metrics/": {
      "credential": None,
      "origin": False
    },
    "POST /api/dee/allocation-policy/": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /api/dee/backtest/": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /api/dee/chat/": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /api/dee/chat/ticket/": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /api/dee/custom-models/": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /api/dee/custom-models/generate/": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /api/dee/memecoin-paper/": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /api/dee/move/": {
      "credential": "privyAccessToken",
      "origin": True
    },
    "POST /api/dee/optimize/": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /api/dee/poly-markets/request/": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /api/dee/portfolio/": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /api/dee/publish/": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /api/dee/strategies/": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /api/dee/studio-chat/": {
      "credential": "walletSession",
      "origin": True
    },
    "POST /api/dee/tested/": {
      "credential": "walletSession",
      "origin": True
    },
    "PUT /api/dee/workspace/": {
      "credential": "walletSession",
      "origin": False
    }
  }
}
