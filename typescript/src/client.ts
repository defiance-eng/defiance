import { CookieJar } from "tough-cookie";
import type { paths as CorePaths } from "./generated/core.js";
import type { paths as StudioPaths, components as StudioModels } from "./generated/studio.js";
import { routes } from "./generated/routes.js";
import { DeeClient } from "./dee.js";
import { McpClient } from "./mcp.js";
import { StrategiesClient } from "./strategies.js";
import { errorAdvice } from "./advice.js";

export const CORE_URL = "https://api.defiance.so";
export const STUDIO_URL = "https://defiance.so";

export type TokenSource = string | (() => string | undefined | Promise<string | undefined>);
export interface ClientOptions {
  /** Trusted service origins. Plain HTTP is supported on loopback for local development. */
  coreUrl?: string;
  studioUrl?: string;
  /** Optional MCP Streamable HTTP endpoint (defaults to `https://mcp.defiance.so/mcp`). */
  mcpUrl?: string;
  /** Origin to which the wallet session was issued. Browsers set Origin themselves. */
  origin?: string;
  walletSession?: TokenSource;
  /** Used only for operations that explicitly declare the matching credential. */
  privyAccessToken?: TokenSource;
  privyIdentity?: TokenSource;
  fetch?: typeof fetch;
}

type Method = "GET" | "POST" | "PUT" | "DELETE" | "PATCH" | "HEAD" | "OPTIONS";
type KeysForMethod<Paths, M extends Method> = {
  [K in keyof Paths]: Paths[K] extends Record<Lowercase<M>, unknown> ? K : never;
}[keyof Paths] & string;
type Endpoint<Paths, M extends Method, P extends keyof Paths> =
  Paths[P] extends Record<Lowercase<M>, infer E> ? E : never;
type PathKeys<P extends string> =
  P extends `${string}{${infer K}}${infer Rest}` ? K | PathKeys<Rest> : never;
type QueryOf<E> = E extends { parameters: { query?: infer Q } } ? NonNullable<Q> : never;
type JsonBody<E> = E extends { requestBody?: { content: { "application/json": infer Body } } } ? Body : never;
type QueryOptions<Q> = [Q] extends [never] ? { query?: never }
  : {} extends Q ? { query?: Q } : { query: Q };
type BodyOptions<E> = E extends { requestBody: unknown } ? { body: JsonBody<E> } : { body?: JsonBody<E> };
type Options<E, P extends string> = QueryOptions<QueryOf<E>> & BodyOptions<E>
  & ([PathKeys<P>] extends [never] ? { path?: never } : { path: Record<PathKeys<P>, string | number> })
  & { signal?: AbortSignal; accept?: string };
type Args<E, P extends string> = {} extends Options<E, P>
  ? [options?: Options<E, P>] : [options: Options<E, P>];
type Success<E> = E extends { responses: infer R } ? R[{
  [K in keyof R]: K extends string | number ? `${K}` extends `2${string}` ? K : never : never;
}[keyof R]] : never;
type DecodeContent<C> = { [M in keyof C]:
  M extends "text/event-stream" ? ReadableStream<Uint8Array> :
  M extends "application/json" | `${string}+json` ? C[M] :
  M extends `text/${string}` ? string : ArrayBuffer;
}[keyof C];
type Decoded<R> = R extends { content: infer C } ? DecodeContent<C> : undefined;
type Output<E> = Decoded<Success<E>>;

type Surface = keyof typeof routes;
type Credential = "walletSession" | "privyAccessToken" | "privyIdentity";
interface Route { credential: Credential | null; origin: boolean }
interface TransportOptions {
  path?: Record<string, string | number>;
  query?: object;
  body?: unknown;
  signal?: AbortSignal;
  accept?: string;
}

/** Preserves the HTTP status, parsed JSON (or text) and Retry-After for caller-controlled recovery. */
export class DefianceApiError extends Error {
  /** What to do about it, when the reply itself does not say: an expired session, a used-up allowance, a rate limit. */
  public readonly hint?: string;
  /** Milliseconds to wait before retrying, from Retry-After. */
  public readonly retryAfterMs?: number;
  /** The reply's own `code` and `message`, which Studio sends on refusals since Dec 10, 2026. */
  public readonly code?: string;
  public readonly reason?: string;

  constructor(
    public readonly status: number,
    public readonly body: unknown,
    public readonly retryAfter: string | null,
    public readonly rawBody?: string,
  ) {
    const reply = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
    const reason = [reply.message, reply.error].find((v): v is string => typeof v === "string" && v.trim() !== "");
    super(`Defiance request failed (HTTP ${status})${reason ? `: ${reason.slice(0, 300)}` : ""}`);
    this.name = "DefianceApiError";
    const advice = errorAdvice(status, body, retryAfter);
    this.hint = advice.hint;
    this.retryAfterMs = advice.retryAfterMs;
    if (typeof reply.code === "string") this.code = reply.code;
    if (reason) this.reason = reason;
  }
}

function serviceOrigin(value: string): string {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && local)) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new TypeError("Expected an HTTPS origin, or a loopback HTTP origin");
  }
  return url.origin;
}

function requestUrl(base: string, path: string, options: TransportOptions): URL {
  const rendered = path.replace(/\{([^}]+)\}/g, (_, key: string) => {
    const value = options.path?.[key];
    if (value === undefined || value === null || value === "" || value === "." || value === "..") {
      throw new TypeError(`Invalid path parameter: ${key}`);
    }
    return encodeURIComponent(value);
  });
  const url = new URL(base + rendered);
  for (const [key, raw] of Object.entries(options.query ?? {})) {
    for (const value of Array.isArray(raw) ? raw : [raw]) {
      if (value !== undefined && value !== null) url.searchParams.append(key, String(value));
    }
  }
  return url;
}

const nodeRuntime = typeof (globalThis as { process?: { versions?: { node?: string } } }).process?.versions?.node === "string";
// Studio binds each guest's stored results to a separate HttpOnly cookie for each job type.
const guestJobCookies: Readonly<Record<string, string | undefined>> = {
  "/api/dee/backtest/": "dee_replay_guest",
  "/api/dee/studio-chat/": "dee_quant_guest",
};

function waitForGuestCookie(pending: Promise<void>, signal?: AbortSignal): Promise<void> {
  if (!signal) return pending;
  signal.throwIfAborted();
  return new Promise(resolve => {
    const onAbort = () => resolve();
    signal.addEventListener("abort", onAbort, { once: true });
    pending.then(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    });
  });
}

class Transport {
  private readonly bases: Record<Surface, string>;
  private readonly origin: string;
  private readonly fetcher: typeof fetch;
  /** One in-memory jar per client. Node fetch has no browser cookie store. */
  private readonly cookies = nodeRuntime ? new CookieJar() : undefined;
  private readonly guestStarts = new Map<string, Promise<void>>();

  constructor(private readonly config: ClientOptions) {
    this.bases = { core: serviceOrigin(config.coreUrl ?? CORE_URL), studio: serviceOrigin(config.studioUrl ?? STUDIO_URL) };
    this.origin = serviceOrigin(config.origin ?? (typeof location === "object" ? location.origin : this.bases.studio));
    this.fetcher = config.fetch ?? globalThis.fetch.bind(globalThis);
  }

  async send(surface: Surface, method: Method, path: string, options: TransportOptions): Promise<Response> {
    const routeTable: Readonly<Record<string, Route>> = routes[surface];
    const operation = routeTable[method + " " + path];
    if (!operation) throw new TypeError(`Unknown Defiance operation: ${method} ${path}`);
    const url = requestUrl(this.bases[surface], path, options);
    const headers = new Headers({ Accept: options.accept ?? "application/json" });
    const serialized = options.body === undefined ? undefined : JSON.stringify(options.body);
    if (serialized !== undefined) headers.set("Content-Type", "application/json");
    if (path === "/api/dee/strategies/" && method === "POST" && options.body && typeof options.body === "object"
        && "action" in options.body && options.body.action === "close_position" && "closeFraction" in options.body) {
      const fraction = options.body.closeFraction;
      if (fraction !== undefined && (typeof fraction !== "number" || !Number.isFinite(fraction) || fraction < 0.1 || fraction > 1)) {
        throw new RangeError("closeFraction must be a number from 0.1 through 1");
      }
    }
    const source = operation.credential ? this.config[operation.credential] : undefined;
    const token = typeof source === "function" ? await source() : source;
    if (token) headers.set("Authorization", "Bearer " + token);
    // On the web the browser supplies the page origin and any same-site cookies.
    if (nodeRuntime && (operation.origin || token)) headers.set("Origin", this.origin);
    const dispatch = () => this.fetchWithCookies(url, {
      method, headers, body: serialized, signal: options.signal,
      redirect: "error", credentials: "include", cache: "no-store",
    });
    const guestCookie = !token && surface === "studio" && method === "POST" ? guestJobCookies[path] : undefined;
    const response = guestCookie ? await this.startGuestJob(url, guestCookie, options.signal, dispatch) : await dispatch();
    if (!response.ok) {
      const raw = await response.text();
      let detail: unknown = raw || null;
      try { detail = JSON.parse(raw); } catch { /* Some routes return empty bodies or plain text. */ }
      throw new DefianceApiError(response.status, detail, response.headers.get("retry-after"), raw);
    }
    return response;
  }

  private async startGuestJob(url: URL, cookieName: string, signal: AbortSignal | undefined, dispatch: () => Promise<Response>): Promise<Response> {
    // A browser manages HttpOnly cookies itself. In that case serialize starts until their headers arrive.
    while (!this.cookies?.getCookiesSync(url.href).some(cookie => cookie.key === cookieName)) {
      signal?.throwIfAborted();
      const pending = this.guestStarts.get(cookieName);
      if (pending) {
        await waitForGuestCookie(pending, signal);
        signal?.throwIfAborted();
        continue;
      }
      let release!: () => void;
      this.guestStarts.set(cookieName, new Promise<void>(resolve => { release = resolve; }));
      try {
        return await dispatch();
      } finally {
        this.guestStarts.delete(cookieName);
        release();
      }
    }
    return dispatch();
  }

  private async fetchWithCookies(url: URL, init: RequestInit & { headers: Headers }): Promise<Response> {
    const cookie = this.cookies?.getCookieStringSync(url.href);
    if (cookie) init.headers.set("Cookie", cookie);
    const response = await this.fetcher(url, init);
    if (this.cookies) {
      for (const header of response.headers.getSetCookie()) {
        // Host-only cookies keep separate services and caller-configured origins isolated.
        if (!/;\s*domain\s*=/i.test(header)) this.cookies.setCookieSync(header, url.href, { ignoreError: true });
      }
    }
    return response;
  }
}

export class EndpointClient<Paths> {
  constructor(private readonly transport: Transport, private readonly surface: Surface) {}

  /** For streams, HTML, downloads and callers that need response headers. HTTP errors throw DefianceApiError. */
  requestRaw<M extends Method, P extends KeysForMethod<Paths, M>>(
    method: M, path: P, ...args: Args<Endpoint<Paths, M, P>, P>
  ): Promise<Response> {
    return this.transport.send(this.surface, method, path, args[0] ?? {});
  }

  async request<M extends Method, P extends KeysForMethod<Paths, M>>(
    method: M, path: P, ...args: Args<Endpoint<Paths, M, P>, P>
  ): Promise<Output<Endpoint<Paths, M, P>>> {
    const response = await this.transport.send(this.surface, method, path, args[0] ?? {});
    const media = response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
    let result: unknown;
    if (response.status === 204 || response.status === 205 || method === "HEAD" || !response.body) result = undefined;
    else if (media === "text/event-stream") result = response.body;
    else if (media === "application/json" || media?.endsWith("+json")) result = await response.json();
    else if (media?.startsWith("text/")) result = await response.text();
    else result = await response.arrayBuffer();
    return result as Output<Endpoint<Paths, M, P>>;
  }
}

type MarketQuery = NonNullable<CorePaths["/v1/markets"]["get"]["parameters"]["query"]>;
type BacktestBody = JsonBody<StudioPaths["/api/dee/backtest/"]["post"]>;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** A backtest to start: a prompt or a flow, with the job ID optional. */
export type RunBacktestBody = DistributiveOmit<Extract<BacktestBody, { prompt: unknown } | { flow: unknown }>, "id"> & { id?: string };
type PmRegistryQuery = NonNullable<StudioPaths["/api/dee/pm-registry/"]["get"]["parameters"]["query"]>;
type StudioSchema = StudioModels["schemas"];
export class StudioClient extends EndpointClient<StudioPaths> {
  flowMarkets(): Promise<StudioSchema["StudioPairMeta"][]>;
  flowMarkets(query: { kind: "attention" | "views"; cursor?: string }): Promise<StudioSchema["ReferencePage"]>;
  flowMarkets(query?: { kind: "attention" | "views"; cursor?: string }) {
    return this.request("GET", "/api/dee/flow-markets/", { query });
  }

  backtest(body: BacktestBody, signal?: AbortSignal) {
    return this.request("POST", "/api/dee/backtest/", { body, signal });
  }

  getBacktest(id: string, signal?: AbortSignal) {
    return this.backtest({ id }, signal);
  }

  /**
   * Starts a backtest and polls until it is no longer queued. A missing `id` gets a new UUID.
   * Returns the last job read, which is still `queued` when `timeoutMs` (default 120 s) runs out.
   */
  async runBacktest(
    body: RunBacktestBody,
    options: { timeoutMs?: number; pollMs?: number; signal?: AbortSignal } = {},
  ) {
    const id = body.id ?? globalThis.crypto.randomUUID();
    const deadline = Date.now() + (options.timeoutMs ?? 120_000);
    const pollMs = Math.max(250, options.pollMs ?? 1500);
    let job = await this.backtest({ ...body, id } as BacktestBody, options.signal);
    while (job.status === "queued" && Date.now() + pollMs <= deadline) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(done, pollMs);
        function done() { options.signal?.removeEventListener("abort", stop); resolve(); }
        function stop() { clearTimeout(timer); reject(options.signal?.reason); }
        options.signal?.addEventListener("abort", stop, { once: true });
      });
      job = await this.getBacktest(id, options.signal);
    }
    return job;
  }

  getResearch(jobId: string, signal?: AbortSignal) {
    return this.request("GET", "/api/dee/studio-chat/", { query: { jobId }, signal });
  }

  published(id?: string) {
    return this.request("GET", "/api/dee/publish/", { query: { id } });
  }

  pmRegistry(query?: PmRegistryQuery, signal?: AbortSignal) {
    return this.request("GET", "/api/dee/pm-registry/", { query, signal });
  }
}

export interface WalletChallenge { message: string; nonce: string; expires: number }
export interface WalletSession { token: `0x${string}`; address: `0x${string}`; expires: number }
function readChallenge(value: unknown): WalletChallenge {
  const v = value as Partial<WalletChallenge> | null;
  if (!v || typeof v.message !== "string" || typeof v.nonce !== "string" || typeof v.expires !== "number") {
    throw new Error("Invalid wallet challenge response");
  }
  return { message: v.message, nonce: v.nonce, expires: v.expires };
}
function readSession(value: unknown): WalletSession {
  const v = value as Partial<WalletSession> | null;
  if (!v || typeof v.token !== "string" || !/^0x[\da-f]{64}$/i.test(v.token) ||
      typeof v.address !== "string" || !/^0x[\da-f]{40}$/i.test(v.address) ||
      typeof v.expires !== "number" || !Number.isSafeInteger(v.expires)) {
    throw new Error("Invalid wallet session response");
  }
  return { token: v.token, address: v.address, expires: v.expires };
}

export class DefianceClient {
  readonly core: EndpointClient<CorePaths>;
  readonly studio: StudioClient;
  /** Dee, the autotrade agent: state and runs, chat, and plan replay. */
  readonly dee: DeeClient;
  /** Saved Studio strategies: drafts, chat edits, versioned backtests, tested storage, and HTML reports. */
  readonly strategies: StrategiesClient;
  /** Streamable HTTP MCP client for calling any Defiance MCP tool by name. */
  readonly mcp: McpClient;

  constructor(options: ClientOptions = {}) {
    const transport = new Transport({ ...options });
    this.core = new EndpointClient(transport, "core");
    this.studio = new StudioClient(transport, "studio");
    this.dee = new DeeClient(this.core, this.studio);
    this.strategies = new StrategiesClient(this.studio);
    this.mcp = new McpClient({
      endpoint: options.mcpUrl,
      walletSession: options.walletSession,
      fetch: options.fetch,
    });
  }

  readonly markets = {
    list: (query?: MarketQuery, signal?: AbortSignal) => this.core.request("GET", "/v1/markets", { query, signal }),
    get: (id: string, signal?: AbortSignal) => this.core.request("GET", "/v1/markets/{id}", { path: { id }, signal }),
    categories: () => this.core.request("GET", "/v1/markets/categories"),
  };

  readonly auth = {
    challenge: async (address: string) =>
      readChallenge(await this.core.request("POST", "/v1/auth/challenge", { body: { address } })),
    verify: async (address: string, nonce: string, signature: string) =>
      readSession(await this.core.request("POST", "/v1/auth/verify", { body: { address, nonce, signature } })),
  };
}
