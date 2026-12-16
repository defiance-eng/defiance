/// API surface targeted by a validated route.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Surface {
    Core,
    Studio,
}

/// Credential type declared for a specific operation.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Credential {
    None,
    WalletSession,
    PrivyAccessToken,
}

/// Route metadata ensuring credentials and Origin headers only go to declared operations.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RouteSpec {
    pub credential: Credential,
    pub origin: bool,
}

const fn route(credential: Credential, origin: bool) -> RouteSpec {
    RouteSpec { credential, origin }
}

/// Look up an allowed Defiance Core or AI Studio operation by surface, HTTP method, and path template.
pub fn lookup_route(surface: Surface, method: &str, path: &str) -> Option<RouteSpec> {
    use Credential::*;
    match (surface, method, path) {
        // Core Venue API (https://api.defiance.so)
        (Surface::Core, "GET", "/healthz") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/account") => Some(route(WalletSession, true)),
        (Surface::Core, "GET", "/v1/account/stream") => Some(route(WalletSession, true)),
        (Surface::Core, "POST", "/v1/account/trading-risk") => Some(route(WalletSession, true)),
        (Surface::Core, "GET", "/v1/accounts/{address}") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/accounts/{address}/payments") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/analytics/market-volume") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/analytics/quote-notionals") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/analytics/settlement-reasons") => Some(route(None, false)),
        (Surface::Core, "POST", "/v1/auth/challenge") => Some(route(None, true)),
        (Surface::Core, "POST", "/v1/auth/logout") => Some(route(WalletSession, true)),
        (Surface::Core, "POST", "/v1/auth/verify") => Some(route(None, true)),
        (Surface::Core, "GET", "/v1/auth/wallet-session") => Some(route(WalletSession, true)),
        (Surface::Core, "GET", "/v1/bets/{id}") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/config") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/dee") => Some(route(WalletSession, true)),
        (Surface::Core, "POST", "/v1/dee/commands") => Some(route(WalletSession, true)),
        (Surface::Core, "POST", "/v1/dee/replay") => Some(route(WalletSession, true)),
        (Surface::Core, "GET", "/v1/dee/runs") => Some(route(WalletSession, true)),
        (Surface::Core, "GET", "/v1/dee/runs/{id}/events") => Some(route(WalletSession, true)),
        (Surface::Core, "GET", "/v1/dee/runs/{id}/trades") => Some(route(WalletSession, true)),
        (Surface::Core, "GET", "/v1/dee/stream") => Some(route(WalletSession, true)),
        (Surface::Core, "GET", "/v1/events") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/feed") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/games/mindshare/attention") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/games/mindshare/attention/history") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/games/mindshare/attention/posts") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/games/mindshare/board") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/games/mindshare/breakouts") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/games/mindshare/categories/{key}") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/games/mindshare/categories/{key}/history") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/games/mindshare/reach") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/games/mindshare/reach/history") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/games/mindshare/topics") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/house") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/indices") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/indices/{product}") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/indices/{product}/chart-history") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/indices/{product}/history") => Some(route(None, false)),
        (Surface::Core, "POST", "/v1/intents") => Some(route(WalletSession, true)),
        (Surface::Core, "GET", "/v1/intents/{id}") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/markets") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/markets/categories") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/markets/{id}") => Some(route(None, false)),
        (Surface::Core, "POST", "/v1/positions/close") => Some(route(WalletSession, true)),
        (Surface::Core, "POST", "/v1/positions/close-quotes") => Some(route(WalletSession, true)),
        (Surface::Core, "POST", "/v1/positions/margin") => Some(route(WalletSession, true)),
        (Surface::Core, "POST", "/v1/positions/margin-preview") => Some(route(WalletSession, true)),
        (Surface::Core, "GET", "/v1/posts/peeks") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/posts/{id}/forecasts") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/posts/{id}/outcomes") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/posts/{id}/peek") => Some(route(None, false)),
        (Surface::Core, "POST", "/v1/predictions/latest") => Some(route(None, false)),
        (Surface::Core, "POST", "/v1/probabilities") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/profiles/{id}/identity") => Some(route(None, false)),
        (Surface::Core, "POST", "/v1/quotes") => Some(route(WalletSession, true)),
        (Surface::Core, "POST", "/v1/quotes/capacity") => Some(route(WalletSession, true)),
        (Surface::Core, "GET", "/v1/quotes/{id}") => Some(route(None, false)),
        (Surface::Core, "POST", "/v1/rolling/close") => Some(route(WalletSession, true)),
        (Surface::Core, "POST", "/v1/rolling/close-quotes") => Some(route(WalletSession, true)),
        (Surface::Core, "GET", "/v1/rolling/positions/{id}") => Some(route(WalletSession, true)),
        (Surface::Core, "GET", "/v1/rounds") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/standings") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/traders/{id}") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/vault") => Some(route(None, false)),
        (Surface::Core, "GET", "/v1/vault/history") => Some(route(None, false)),
        (Surface::Core, "POST", "/v1/vault/quotes") => Some(route(WalletSession, true)),

        // Studio API (https://defiance.so)
        (Surface::Studio, "GET", "/api/dee/flow-markets/") => Some(route(None, false)),
        (Surface::Studio, "GET", "/api/dee/poly-markets/") => Some(route(None, false)),
        (Surface::Studio, "POST", "/api/dee/poly-markets/request/") => Some(route(WalletSession, true)),
        (Surface::Studio, "GET", "/api/dee/pm-registry/") => Some(route(None, false)),
        (Surface::Studio, "GET", "/api/dee/ct-accounts/") => Some(route(None, false)),
        (Surface::Studio, "GET", "/api/dee/callouts-directory/") => Some(route(None, false)),
        (Surface::Studio, "GET", "/api/dee/alt-feed/") => Some(route(WalletSession, false)),
        (Surface::Studio, "GET", "/api/dee/live-monitor/") => Some(route(WalletSession, false)),
        (Surface::Studio, "GET", "/api/dee/vault-stats/") => Some(route(None, false)),
        (Surface::Studio, "GET", "/api/dee/vault-curve/") => Some(route(None, false)),
        (Surface::Studio, "GET", "/api/dee/fleet-audit/") => Some(route(None, false)),
        (Surface::Studio, "GET", "/api/strategy-card-metrics/") => Some(route(None, false)),
        (Surface::Studio, "POST", "/api/dee/backtest/") => Some(route(WalletSession, true)),
        (Surface::Studio, "POST", "/api/dee/studio-chat/") => Some(route(WalletSession, true)),
        (Surface::Studio, "GET", "/api/dee/studio-chat/") => Some(route(WalletSession, false)),
        (Surface::Studio, "POST", "/api/dee/optimize/") => Some(route(WalletSession, true)),
        (Surface::Studio, "POST", "/api/dee/tested/") => Some(route(WalletSession, true)),
        (Surface::Studio, "GET", "/api/dee/workspace/") => Some(route(WalletSession, false)),
        (Surface::Studio, "PUT", "/api/dee/workspace/") => Some(route(WalletSession, false)),
        (Surface::Studio, "GET", "/api/dee/custom-models/") => Some(route(WalletSession, false)),
        (Surface::Studio, "POST", "/api/dee/custom-models/") => Some(route(WalletSession, true)),
        (Surface::Studio, "DELETE", "/api/dee/custom-models/") => Some(route(WalletSession, true)),
        (Surface::Studio, "POST", "/api/dee/custom-models/generate/") => Some(route(WalletSession, true)),
        (Surface::Studio, "GET", "/api/dee/publish/") => Some(route(None, false)),
        (Surface::Studio, "POST", "/api/dee/publish/") => Some(route(WalletSession, true)),
        (Surface::Studio, "GET", "/api/dee/strategies/") => Some(route(WalletSession, false)),
        (Surface::Studio, "POST", "/api/dee/strategies/") => Some(route(WalletSession, true)),
        (Surface::Studio, "GET", "/api/dee/strategies/report/") => Some(route(WalletSession, false)),
        (Surface::Studio, "GET", "/api/dee/allocation-policy/") => Some(route(None, false)),
        (Surface::Studio, "POST", "/api/dee/allocation-policy/") => Some(route(WalletSession, true)),
        (Surface::Studio, "GET", "/api/dee/portfolio/") => Some(route(WalletSession, false)),
        (Surface::Studio, "POST", "/api/dee/portfolio/") => Some(route(WalletSession, true)),
        (Surface::Studio, "POST", "/api/dee/chat/") => Some(route(WalletSession, true)),
        (Surface::Studio, "POST", "/api/dee/chat/ticket/") => Some(route(WalletSession, true)),
        (Surface::Studio, "POST", "/api/dee/memecoin-paper/") => Some(route(WalletSession, true)),
        (Surface::Studio, "POST", "/api/dee/move/") => Some(route(PrivyAccessToken, true)),
        (Surface::Studio, "GET", "/api/perp-prices/") => Some(route(None, false)),
        _ => Option::None,
    }
}
