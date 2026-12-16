use crate::dee::DeeClient;
use crate::error::{DefianceApiError, DefianceError, Result};
use crate::mcp::{validate_mcp_url, McpClient, MCP_URL};
use crate::routes::{lookup_route, Credential, Surface};
use crate::strategies::StrategiesClient;
use chrono::Utc;
use reqwest::cookie::{CookieStore, Jar};
use reqwest::header::{HeaderMap, HeaderValue, ACCEPT, AUTHORIZATION, CONTENT_TYPE, ORIGIN};
use reqwest::{Method, Response};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::{Mutex, Notify};
use url::Url;
use uuid::Uuid;

pub const CORE_URL: &str = "https://api.defiance.so";
pub const STUDIO_URL: &str = "https://defiance.so";

/// Async token provider closure for dynamic or auto-renewing wallet sessions.
pub type TokenProvider = Arc<
    dyn Fn() -> Pin<Box<dyn Future<Output = Result<Option<String>>> + Send>> + Send + Sync,
>;

#[derive(Clone, Default)]
pub struct ClientOptions {
    pub core_url: Option<String>,
    pub studio_url: Option<String>,
    pub mcp_url: Option<String>,
    pub origin: Option<String>,
    pub wallet_session: Option<String>,
    pub wallet_session_provider: Option<TokenProvider>,
    pub privy_access_token: Option<String>,
    pub timeout: Option<Duration>,
}

impl ClientOptions {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn core_url(mut self, url: impl Into<String>) -> Self {
        self.core_url = Some(url.into());
        self
    }

    pub fn studio_url(mut self, url: impl Into<String>) -> Self {
        self.studio_url = Some(url.into());
        self
    }

    pub fn mcp_url(mut self, url: impl Into<String>) -> Self {
        self.mcp_url = Some(url.into());
        self
    }

    pub fn origin(mut self, origin: impl Into<String>) -> Self {
        self.origin = Some(origin.into());
        self
    }

    pub fn wallet_session(mut self, token: impl Into<String>) -> Self {
        self.wallet_session = Some(token.into());
        self
    }

    pub fn wallet_session_provider(mut self, provider: TokenProvider) -> Self {
        self.wallet_session_provider = Some(provider);
        self
    }

    pub fn privy_access_token(mut self, token: impl Into<String>) -> Self {
        self.privy_access_token = Some(token.into());
        self
    }

    pub fn timeout(mut self, timeout: Duration) -> Self {
        self.timeout = Some(timeout);
        self
    }
}

#[derive(Debug, Clone, Default)]
pub struct RequestOptions {
    pub path: HashMap<String, String>,
    pub query: Vec<(String, String)>,
    pub body: Option<Value>,
    pub accept: Option<String>,
}

impl RequestOptions {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn path(mut self, key: impl Into<String>, value: impl Into<String>) -> Self {
        self.path.insert(key.into(), value.into());
        self
    }

    pub fn query(mut self, key: impl Into<String>, value: impl Into<String>) -> Self {
        self.query.push((key.into(), value.into()));
        self
    }

    pub fn body(mut self, body: Value) -> Self {
        self.body = Some(body);
        self
    }

    pub fn accept(mut self, accept: impl Into<String>) -> Self {
        self.accept = Some(accept.into());
        self
    }
}

pub(crate) fn validate_service_origin(raw: &str) -> Result<String> {
    let parsed = Url::parse(raw)?;
    let host = parsed.host_str().unwrap_or("");
    let is_local = matches!(host, "localhost" | "127.0.0.1" | "[::1]" | "::1");
    let scheme_ok = parsed.scheme() == "https" || (parsed.scheme() == "http" && is_local);
    if !scheme_ok
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.path() != "/"
        || parsed.query().is_some()
        || parsed.fragment().is_some()
    {
        return Err(DefianceError::InvalidInput(
            "Expected an HTTPS origin, or a loopback HTTP origin".to_string(),
        ));
    }
    Ok(parsed.origin().ascii_serialization())
}

fn encode_path_segment(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for b in value.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => {
                out.push_str(&format!("%{:02X}", b));
            }
        }
    }
    out
}

fn build_request_url(base: &str, path_template: &str, opts: &RequestOptions) -> Result<Url> {
    let mut rendered = String::with_capacity(path_template.len());
    let mut chars = path_template.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '{' {
            let mut key = String::new();
            for next in chars.by_ref() {
                if next == '}' {
                    break;
                }
                key.push(next);
            }
            let val = opts.path.get(&key).map(String::as_str).unwrap_or("");
            if val.is_empty() || val == "." || val == ".." {
                return Err(DefianceError::InvalidInput(format!(
                    "Invalid path parameter: {key}"
                )));
            }
            rendered.push_str(&encode_path_segment(val));
        } else {
            rendered.push(ch);
        }
    }

    let mut url = Url::parse(&format!("{base}{rendered}"))?;
    if !opts.query.is_empty() {
        let mut pairs = url.query_pairs_mut();
        for (k, v) in &opts.query {
            pairs.append_pair(k, v);
        }
    }
    Ok(url)
}

fn guest_job_cookie(path: &str) -> Option<&'static str> {
    match path {
        "/api/dee/backtest/" => Some("dee_replay_guest"),
        "/api/dee/studio-chat/" => Some("dee_quant_guest"),
        _ => None,
    }
}

pub(crate) struct Transport {
    core_base: String,
    studio_base: String,
    origin: String,
    wallet_session: Option<String>,
    wallet_session_provider: Option<TokenProvider>,
    privy_access_token: Option<String>,
    jar: Arc<Jar>,
    http: reqwest::Client,
    guest_locks: Mutex<HashMap<&'static str, Arc<Notify>>>,
}

impl Transport {
    pub(crate) fn new(options: ClientOptions) -> Result<Self> {
        let core_base = validate_service_origin(options.core_url.as_deref().unwrap_or(CORE_URL))?;
        let studio_base =
            validate_service_origin(options.studio_url.as_deref().unwrap_or(STUDIO_URL))?;
        let origin = validate_service_origin(options.origin.as_deref().unwrap_or(&studio_base))?;
        let jar = Arc::new(Jar::default());
        let mut builder = reqwest::Client::builder()
            .cookie_provider(Arc::clone(&jar))
            .redirect(reqwest::redirect::Policy::none());
        if let Some(timeout) = options.timeout {
            builder = builder.timeout(timeout);
        }
        let http = builder.build()?;
        Ok(Self {
            core_base,
            studio_base,
            origin,
            wallet_session: options.wallet_session,
            wallet_session_provider: options.wallet_session_provider,
            privy_access_token: options.privy_access_token,
            jar,
            http,
            guest_locks: Mutex::new(HashMap::new()),
        })
    }

    pub(crate) async fn resolve_credential(&self, cred: Credential) -> Result<Option<String>> {
        match cred {
            Credential::None => Ok(None),
            Credential::WalletSession => {
                if let Some(provider) = &self.wallet_session_provider {
                    provider().await
                } else {
                    Ok(self.wallet_session.clone())
                }
            }
            Credential::PrivyAccessToken => Ok(self.privy_access_token.clone()),
        }
    }

    fn has_cookie(&self, url: &Url, name: &str) -> bool {
        let Some(hv) = self.jar.cookies(url) else {
            return false;
        };
        let Ok(s) = hv.to_str() else {
            return false;
        };
        s.split(';').any(|part| {
            part.trim()
                .split_once('=')
                .map(|(k, _)| k.trim() == name)
                .unwrap_or(false)
        })
    }

    pub(crate) async fn send(
        &self,
        surface: Surface,
        method: &str,
        path: &str,
        opts: RequestOptions,
    ) -> Result<Response> {
        let method_upper = method.to_uppercase();
        let Some(spec) = lookup_route(surface, &method_upper, path) else {
            return Err(DefianceError::UnknownOperation(format!(
                "{method_upper} {path}"
            )));
        };

        if path == "/api/dee/strategies/" && method_upper == "POST" {
            if let Some(body) = &opts.body {
                if body.get("action").and_then(Value::as_str) == Some("close_position") {
                    if let Some(frac) = body.get("closeFraction") {
                        let valid = frac
                            .as_f64()
                            .map(|f| f.is_finite() && (0.1..=1.0).contains(&f))
                            .unwrap_or(false);
                        if !valid {
                            return Err(DefianceError::InvalidInput(
                                "closeFraction must be a number from 0.1 through 1".to_string(),
                            ));
                        }
                    }
                }
            }
        }

        let base = match surface {
            Surface::Core => &self.core_base,
            Surface::Studio => &self.studio_base,
        };
        let url = build_request_url(base, path, &opts)?;
        let token = self.resolve_credential(spec.credential).await?;

        let mut headers = HeaderMap::new();
        let accept_val = opts.accept.as_deref().unwrap_or("application/json");
        headers.insert(
            ACCEPT,
            HeaderValue::from_str(accept_val).map_err(|e| {
                DefianceError::InvalidInput(format!("Invalid Accept header: {e}"))
            })?,
        );
        if opts.body.is_some() {
            headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
        }
        if let Some(tok) = &token {
            let bearer = format!("Bearer {tok}");
            headers.insert(
                AUTHORIZATION,
                HeaderValue::from_str(&bearer).map_err(|e| {
                    DefianceError::InvalidInput(format!("Invalid Authorization token: {e}"))
                })?,
            );
        }
        if spec.origin || token.is_some() {
            headers.insert(
                ORIGIN,
                HeaderValue::from_str(&self.origin).map_err(|e| {
                    DefianceError::InvalidInput(format!("Invalid Origin header: {e}"))
                })?,
            );
        }

        let parsed_method = Method::from_bytes(method_upper.as_bytes()).map_err(|e| {
            DefianceError::InvalidInput(format!("Invalid HTTP method {method_upper}: {e}"))
        })?;
        let serialized = match &opts.body {
            Some(v) => Some(serde_json::to_vec(v)?),
            None => None,
        };

        let guest_cookie = if token.is_none() && surface == Surface::Studio && method_upper == "POST"
        {
            guest_job_cookie(path)
        } else {
            None
        };

        let resp = if let Some(cookie_name) = guest_cookie {
            self.send_with_guest_serialization(cookie_name, &url, parsed_method, headers, serialized)
                .await?
        } else {
            self.dispatch(url, parsed_method, headers, serialized).await?
        };

        if !resp.status().is_success() {
            let status = resp.status().as_u16();
            let retry_after = resp
                .headers()
                .get("retry-after")
                .and_then(|v| v.to_str().ok())
                .map(str::to_string);
            let raw = resp.text().await.unwrap_or_default();
            let detail = if raw.is_empty() {
                Value::Null
            } else {
                serde_json::from_str::<Value>(&raw).unwrap_or_else(|_| Value::String(raw.clone()))
            };
            return Err(DefianceError::Api(DefianceApiError::new(
                status,
                detail,
                retry_after,
                raw,
            )));
        }

        Ok(resp)
    }

    async fn send_with_guest_serialization(
        &self,
        cookie_name: &'static str,
        url: &Url,
        method: Method,
        headers: HeaderMap,
        body: Option<Vec<u8>>,
    ) -> Result<Response> {
        loop {
            if self.has_cookie(url, cookie_name) {
                return self.dispatch(url.clone(), method, headers, body).await;
            }
            let waiter = {
                let mut map = self.guest_locks.lock().await;
                if let Some(existing) = map.get(cookie_name) {
                    Some(Arc::clone(existing))
                } else {
                    map.insert(cookie_name, Arc::new(Notify::new()));
                    None
                }
            };
            if let Some(notify) = waiter {
                notify.notified().await;
                continue;
            }
            let result = self.dispatch(url.clone(), method, headers, body).await;
            let notify = {
                let mut map = self.guest_locks.lock().await;
                map.remove(cookie_name)
            };
            if let Some(n) = notify {
                n.notify_waiters();
            }
            return result;
        }
    }

    pub(crate) async fn post_external(
        &self,
        url: Url,
        headers: HeaderMap,
        body: Vec<u8>,
    ) -> Result<Response> {
        self.dispatch(url, Method::POST, headers, Some(body)).await
    }

    async fn dispatch(
        &self,
        url: Url,
        method: Method,
        headers: HeaderMap,
        body: Option<Vec<u8>>,
    ) -> Result<Response> {
        let mut req = self.http.request(method, url).headers(headers);
        if let Some(bytes) = body {
            req = req.body(bytes);
        }
        Ok(req.send().await?)
    }
}

/// Low-level validated client for either the Core Venue or AI Studio surface.
#[derive(Clone)]
pub struct EndpointClient {
    transport: Arc<Transport>,
    surface: Surface,
}

impl EndpointClient {
    pub(crate) fn new(transport: Arc<Transport>, surface: Surface) -> Self {
        Self { transport, surface }
    }

    pub async fn request_raw(
        &self,
        method: &str,
        path: &str,
        options: RequestOptions,
    ) -> Result<Response> {
        self.transport.send(self.surface, method, path, options).await
    }

    pub async fn request(&self, method: &str, path: &str, options: RequestOptions) -> Result<Value> {
        let resp = self.request_raw(method, path, options).await?;
        let status = resp.status().as_u16();
        if status == 204 || status == 205 || method.eq_ignore_ascii_case("HEAD") {
            return Ok(Value::Null);
        }
        let media = resp
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .map(|s| s.split(';').next().unwrap_or("").trim().to_ascii_lowercase())
            .unwrap_or_default();
        let text = resp.text().await?;
        if text.is_empty() {
            return Ok(Value::Null);
        }
        if media == "application/json" || media.ends_with("+json") {
            Ok(serde_json::from_str(&text)?)
        } else {
            Ok(Value::String(text))
        }
    }
}

/// Options for polling `StudioClient::run_backtest`.
#[derive(Debug, Clone, Copy)]
pub struct RunBacktestOptions {
    pub timeout: Duration,
    pub poll_interval: Duration,
}

impl Default for RunBacktestOptions {
    fn default() -> Self {
        Self {
            timeout: Duration::from_secs(120),
            poll_interval: Duration::from_millis(1500),
        }
    }
}

/// AI Studio client (`https://defiance.so`).
#[derive(Clone)]
pub struct StudioClient {
    endpoint: EndpointClient,
}

impl StudioClient {
    pub(crate) fn new(transport: Arc<Transport>) -> Self {
        Self {
            endpoint: EndpointClient::new(transport, Surface::Studio),
        }
    }

    pub async fn request(&self, method: &str, path: &str, options: RequestOptions) -> Result<Value> {
        self.endpoint.request(method, path, options).await
    }

    pub async fn request_raw(
        &self,
        method: &str,
        path: &str,
        options: RequestOptions,
    ) -> Result<Response> {
        self.endpoint.request_raw(method, path, options).await
    }

    pub async fn flow_markets(&self) -> Result<Value> {
        self.request("GET", "/api/dee/flow-markets/", RequestOptions::new())
            .await
    }

    pub async fn vault_stats(&self) -> Result<Value> {
        self.request("GET", "/api/dee/vault-stats/", RequestOptions::new())
            .await
    }

    pub async fn published(&self, id: Option<&str>) -> Result<Value> {
        let mut opts = RequestOptions::new();
        if let Some(id) = id {
            opts = opts.query("id", id);
        }
        self.request("GET", "/api/dee/publish/", opts).await
    }

    pub async fn pm_registry(&self, query: &[(&str, &str)]) -> Result<Value> {
        let mut opts = RequestOptions::new();
        for (k, v) in query {
            opts = opts.query(*k, *v);
        }
        self.request("GET", "/api/dee/pm-registry/", opts).await
    }

    pub async fn alt_feed(&self, query: &[(&str, &str)]) -> Result<Value> {
        let mut opts = RequestOptions::new();
        for (k, v) in query {
            opts = opts.query(*k, *v);
        }
        self.request("GET", "/api/dee/alt-feed/", opts).await
    }

    pub async fn backtest(&self, body: Value) -> Result<Value> {
        self.request("POST", "/api/dee/backtest/", RequestOptions::new().body(body))
            .await
    }

    pub async fn get_backtest(&self, id: &str) -> Result<Value> {
        self.backtest(json!({ "id": id })).await
    }

    /// Start a server backtest job (generating a UUID if `body["id"]` is absent) and poll until done.
    pub async fn run_backtest(
        &self,
        mut body: Value,
        options: RunBacktestOptions,
    ) -> Result<Value> {
        let id = body
            .get("id")
            .and_then(Value::as_str)
            .map(str::to_string)
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        if let Some(obj) = body.as_object_mut() {
            obj.insert("id".to_string(), Value::String(id.clone()));
        }
        let poll = options.poll_interval.max(Duration::from_millis(250));
        let deadline = tokio::time::Instant::now() + options.timeout;
        let mut job = self.backtest(body).await?;
        while job.get("status").and_then(Value::as_str) == Some("queued")
            && tokio::time::Instant::now() + poll <= deadline
        {
            tokio::time::sleep(poll).await;
            job = self.get_backtest(&id).await?;
        }
        Ok(job)
    }

    pub async fn get_research(&self, job_id: &str) -> Result<Value> {
        self.request(
            "GET",
            "/api/dee/studio-chat/",
            RequestOptions::new().query("jobId", job_id),
        )
        .await
    }
}

/// Markets read helper (`https://api.defiance.so/v1/markets`).
#[derive(Clone)]
pub struct MarketsClient {
    core: EndpointClient,
}

impl MarketsClient {
    pub(crate) fn new(core: EndpointClient) -> Self {
        Self { core }
    }

    pub async fn list(&self, query: &[(&str, &str)]) -> Result<Value> {
        let mut opts = RequestOptions::new();
        for (k, v) in query {
            opts = opts.query(*k, *v);
        }
        self.core.request("GET", "/v1/markets", opts).await
    }

    pub async fn get(&self, id: &str) -> Result<Value> {
        self.core
            .request("GET", "/v1/markets/{id}", RequestOptions::new().path("id", id))
            .await
    }

    pub async fn categories(&self) -> Result<Value> {
        self.core
            .request("GET", "/v1/markets/categories", RequestOptions::new())
            .await
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WalletChallenge {
    pub message: String,
    pub nonce: String,
    pub expires: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WalletSession {
    pub token: String,
    pub address: String,
    pub expires: i64,
}

/// Wallet authentication helper (`POST /v1/auth/challenge`, `/v1/auth/verify`, `/v1/auth/logout`).
#[derive(Clone)]
pub struct AuthClient {
    core: EndpointClient,
}

impl AuthClient {
    pub(crate) fn new(core: EndpointClient) -> Self {
        Self { core }
    }

    pub async fn challenge(&self, address: &str) -> Result<WalletChallenge> {
        let value = self
            .core
            .request(
                "POST",
                "/v1/auth/challenge",
                RequestOptions::new().body(json!({ "address": address })),
            )
            .await?;
        serde_json::from_value(value).map_err(DefianceError::Json)
    }

    pub async fn verify(
        &self,
        address: &str,
        signature: &str,
        nonce: &str,
    ) -> Result<WalletSession> {
        let value = self
            .core
            .request(
                "POST",
                "/v1/auth/verify",
                RequestOptions::new().body(json!({
                    "address": address,
                    "signature": signature,
                    "nonce": nonce,
                })),
            )
            .await?;
        let session: WalletSession = serde_json::from_value(value)?;
        let token_ok = session.token.starts_with("0x")
            && session.token.len() == 66
            && session.token[2..].bytes().all(|b| b.is_ascii_hexdigit());
        let addr_ok = session.address.starts_with("0x")
            && session.address.len() == 42
            && session.address[2..].bytes().all(|b| b.is_ascii_hexdigit());
        if !token_ok || !addr_ok {
            return Err(DefianceError::InvalidInput(
                "Invalid wallet session response".to_string(),
            ));
        }
        Ok(session)
    }

    pub async fn wallet_session(&self) -> Result<Value> {
        self.core
            .request("GET", "/v1/auth/wallet-session", RequestOptions::new())
            .await
    }

    pub async fn logout(&self) -> Result<()> {
        let _ = self
            .core
            .request("POST", "/v1/auth/logout", RequestOptions::new())
            .await?;
        Ok(())
    }
}

/// Pluggable async Ethereum wallet signer (wrap `alloy::signers::Signer`, HSM, or custom signer).
pub trait WalletSigner: Send + Sync {
    fn address(&self) -> &str;
    fn sign_message<'a>(
        &'a self,
        message: &'a str,
    ) -> Pin<Box<dyn Future<Output = std::result::Result<String, String>> + Send + 'a>>;
}

/// Perform challenge-response wallet sign-in against `POST /v1/auth/challenge` and `/v1/auth/verify`.
pub async fn authenticate_with_wallet<S: WalletSigner + ?Sized>(
    signer: &S,
    options: ClientOptions,
) -> Result<WalletSession> {
    let client = DefianceClient::with_options(options)?;
    let challenge = client.auth().challenge(signer.address()).await?;
    let signature = signer
        .sign_message(&challenge.message)
        .await
        .map_err(DefianceError::Signer)?;
    client
        .auth()
        .verify(signer.address(), &signature, &challenge.nonce)
        .await
}

/// Auto-renewing 7-day wallet session manager that keeps private keys local.
pub struct WalletSessionManager<S: WalletSigner + 'static> {
    signer: Arc<S>,
    options: ClientOptions,
    refresh_margin_secs: i64,
    cached: Arc<Mutex<Option<WalletSession>>>,
}

impl<S: WalletSigner + 'static> WalletSessionManager<S> {
    pub fn new(signer: S, options: ClientOptions) -> Self {
        Self {
            signer: Arc::new(signer),
            options,
            refresh_margin_secs: 300,
            cached: Arc::new(Mutex::new(None)),
        }
    }

    pub async fn token(&self) -> Result<String> {
        let mut guard = self.cached.lock().await;
        let now = Utc::now().timestamp();
        if let Some(session) = guard.as_ref() {
            if session.expires > now + self.refresh_margin_secs {
                return Ok(session.token.clone());
            }
        }
        let session = authenticate_with_wallet(self.signer.as_ref(), self.options.clone()).await?;
        let token = session.token.clone();
        *guard = Some(session);
        Ok(token)
    }

    /// Convert into a `TokenProvider` suitable for `ClientOptions::wallet_session_provider`.
    pub fn into_provider(self) -> TokenProvider {
        let mgr = Arc::new(self);
        Arc::new(move || {
            let mgr = Arc::clone(&mgr);
            Box::pin(async move { mgr.token().await.map(Some) })
        })
    }
}

/// Unified client for Defiance Core (`https://api.defiance.so`), AI Studio (`https://defiance.so`), and MCP (`https://mcp.defiance.so/mcp`).
#[derive(Clone)]
pub struct DefianceClient {
    core: EndpointClient,
    studio: StudioClient,
    markets: MarketsClient,
    auth: AuthClient,
    dee: DeeClient,
    strategies: StrategiesClient,
    mcp: McpClient,
}

impl DefianceClient {
    pub fn new() -> Result<Self> {
        Self::with_options(ClientOptions::default())
    }

    pub fn with_options(options: ClientOptions) -> Result<Self> {
        let mcp_endpoint = validate_mcp_url(options.mcp_url.as_deref().unwrap_or(MCP_URL))?;
        let transport = Arc::new(Transport::new(options)?);
        let core = EndpointClient::new(Arc::clone(&transport), Surface::Core);
        let studio = StudioClient::new(Arc::clone(&transport));
        let markets = MarketsClient::new(core.clone());
        let auth = AuthClient::new(core.clone());
        let dee = DeeClient::new(core.clone(), studio.clone());
        let strategies = StrategiesClient::new(studio.clone());
        let mcp = McpClient::new(transport, mcp_endpoint);
        Ok(Self {
            core,
            studio,
            markets,
            auth,
            dee,
            strategies,
            mcp,
        })
    }

    pub fn core(&self) -> &EndpointClient {
        &self.core
    }

    pub fn studio(&self) -> &StudioClient {
        &self.studio
    }

    pub fn markets(&self) -> &MarketsClient {
        &self.markets
    }

    pub fn auth(&self) -> &AuthClient {
        &self.auth
    }

    pub fn dee(&self) -> &DeeClient {
        &self.dee
    }

    pub fn strategies(&self) -> &StrategiesClient {
        &self.strategies
    }

    pub fn mcp(&self) -> &McpClient {
        &self.mcp
    }
}
