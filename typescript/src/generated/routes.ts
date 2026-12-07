// Generated from the public Defiance API specifications by scripts/generate.mjs.
export const routes = {
  "core": {
    "GET /healthz": {
      "credential": null,
      "origin": false
    },
    "GET /v1/account": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /v1/account/stream": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /v1/account/trading-risk": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /v1/accounts/{address}": {
      "credential": null,
      "origin": false
    },
    "GET /v1/accounts/{address}/payments": {
      "credential": null,
      "origin": false
    },
    "GET /v1/analytics/market-volume": {
      "credential": null,
      "origin": false
    },
    "GET /v1/analytics/quote-notionals": {
      "credential": null,
      "origin": false
    },
    "GET /v1/analytics/settlement-reasons": {
      "credential": null,
      "origin": false
    },
    "POST /v1/auth/challenge": {
      "credential": null,
      "origin": true
    },
    "POST /v1/auth/logout": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /v1/auth/verify": {
      "credential": null,
      "origin": true
    },
    "GET /v1/auth/wallet-session": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /v1/bets/{id}": {
      "credential": null,
      "origin": false
    },
    "GET /v1/config": {
      "credential": null,
      "origin": false
    },
    "GET /v1/dee": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /v1/dee/commands": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /v1/dee/replay": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /v1/dee/runs": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /v1/dee/runs/{id}/events": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /v1/dee/runs/{id}/trades": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /v1/dee/stream": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /v1/events": {
      "credential": null,
      "origin": false
    },
    "GET /v1/feed": {
      "credential": null,
      "origin": false
    },
    "GET /v1/games/mindshare/attention": {
      "credential": null,
      "origin": false
    },
    "GET /v1/games/mindshare/attention/history": {
      "credential": null,
      "origin": false
    },
    "GET /v1/games/mindshare/attention/posts": {
      "credential": null,
      "origin": false
    },
    "GET /v1/games/mindshare/board": {
      "credential": null,
      "origin": false
    },
    "GET /v1/games/mindshare/breakouts": {
      "credential": null,
      "origin": false
    },
    "GET /v1/games/mindshare/categories/{key}": {
      "credential": null,
      "origin": false
    },
    "GET /v1/games/mindshare/categories/{key}/history": {
      "credential": null,
      "origin": false
    },
    "GET /v1/games/mindshare/reach": {
      "credential": null,
      "origin": false
    },
    "GET /v1/games/mindshare/reach/history": {
      "credential": null,
      "origin": false
    },
    "GET /v1/games/mindshare/topics": {
      "credential": null,
      "origin": false
    },
    "GET /v1/house": {
      "credential": null,
      "origin": false
    },
    "GET /v1/indices": {
      "credential": null,
      "origin": false
    },
    "GET /v1/indices/{product}": {
      "credential": null,
      "origin": false
    },
    "GET /v1/indices/{product}/chart-history": {
      "credential": null,
      "origin": false
    },
    "GET /v1/indices/{product}/history": {
      "credential": null,
      "origin": false
    },
    "POST /v1/intents": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /v1/intents/{id}": {
      "credential": null,
      "origin": false
    },
    "GET /v1/markets": {
      "credential": null,
      "origin": false
    },
    "GET /v1/markets/categories": {
      "credential": null,
      "origin": false
    },
    "GET /v1/markets/{id}": {
      "credential": null,
      "origin": false
    },
    "POST /v1/positions/close": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /v1/positions/close-quotes": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /v1/positions/margin": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /v1/positions/margin-preview": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /v1/posts/peeks": {
      "credential": null,
      "origin": false
    },
    "GET /v1/posts/{id}/forecasts": {
      "credential": null,
      "origin": false
    },
    "GET /v1/posts/{id}/outcomes": {
      "credential": null,
      "origin": false
    },
    "GET /v1/posts/{id}/peek": {
      "credential": null,
      "origin": false
    },
    "POST /v1/predictions/latest": {
      "credential": null,
      "origin": false
    },
    "POST /v1/probabilities": {
      "credential": null,
      "origin": false
    },
    "GET /v1/profiles/{id}/identity": {
      "credential": null,
      "origin": false
    },
    "POST /v1/quotes": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /v1/quotes/capacity": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /v1/quotes/{id}": {
      "credential": null,
      "origin": false
    },
    "POST /v1/rolling/close": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /v1/rolling/close-quotes": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /v1/rolling/positions/{id}": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /v1/rounds": {
      "credential": null,
      "origin": false
    },
    "GET /v1/standings": {
      "credential": null,
      "origin": false
    },
    "GET /v1/traders/{id}": {
      "credential": null,
      "origin": false
    },
    "GET /v1/vault": {
      "credential": null,
      "origin": false
    },
    "GET /v1/vault/history": {
      "credential": null,
      "origin": false
    },
    "POST /v1/vault/quotes": {
      "credential": "walletSession",
      "origin": true
    }
  },
  "studio": {
    "GET /api/dee/flow-markets/": {
      "credential": null,
      "origin": false
    },
    "GET /api/dee/poly-markets/": {
      "credential": null,
      "origin": false
    },
    "POST /api/dee/poly-markets/request/": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /api/dee/pm-registry/": {
      "credential": null,
      "origin": false
    },
    "GET /api/dee/ct-accounts/": {
      "credential": null,
      "origin": false
    },
    "GET /api/dee/callouts-directory/": {
      "credential": null,
      "origin": false
    },
    "GET /api/dee/alt-feed/": {
      "credential": "walletSession",
      "origin": false
    },
    "GET /api/dee/live-monitor/": {
      "credential": "walletSession",
      "origin": false
    },
    "GET /api/dee/vault-stats/": {
      "credential": null,
      "origin": false
    },
    "GET /api/dee/vault-curve/": {
      "credential": null,
      "origin": false
    },
    "GET /api/strategy-card-metrics/": {
      "credential": null,
      "origin": false
    },
    "POST /api/dee/backtest/": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /api/dee/studio-chat/": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /api/dee/studio-chat/": {
      "credential": "walletSession",
      "origin": false
    },
    "POST /api/dee/optimize/": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /api/dee/tested/": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /api/dee/workspace/": {
      "credential": "walletSession",
      "origin": false
    },
    "PUT /api/dee/workspace/": {
      "credential": "walletSession",
      "origin": false
    },
    "GET /api/dee/custom-models/": {
      "credential": "walletSession",
      "origin": false
    },
    "POST /api/dee/custom-models/": {
      "credential": "walletSession",
      "origin": true
    },
    "DELETE /api/dee/custom-models/": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /api/dee/custom-models/generate/": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /api/dee/publish/": {
      "credential": null,
      "origin": false
    },
    "POST /api/dee/publish/": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /api/dee/strategies/": {
      "credential": "walletSession",
      "origin": false
    },
    "POST /api/dee/strategies/": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /api/dee/strategies/report/": {
      "credential": "walletSession",
      "origin": false
    },
    "GET /api/dee/allocation-policy/": {
      "credential": null,
      "origin": false
    },
    "POST /api/dee/allocation-policy/": {
      "credential": "walletSession",
      "origin": true
    },
    "GET /api/dee/portfolio/": {
      "credential": "walletSession",
      "origin": false
    },
    "POST /api/dee/portfolio/": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /api/dee/chat/": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /api/dee/chat/ticket/": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /api/dee/memecoin-paper/": {
      "credential": "walletSession",
      "origin": true
    },
    "POST /api/dee/move/": {
      "credential": "privyAccessToken",
      "origin": true
    },
    "GET /api/perp-prices/": {
      "credential": null,
      "origin": false
    }
  }
} as const;
