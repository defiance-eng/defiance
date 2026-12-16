import { DefianceApiError, type TokenSource } from "./client.js";

export const MCP_URL = "https://mcp.defiance.so/mcp";

export interface McpTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  annotations?: Record<string, unknown>;
}

export interface McpContentBlock {
  type: string;
  text?: string;
  [key: string]: unknown;
}

export interface McpCallResult<T = unknown> {
  content: McpContentBlock[];
  structuredContent?: T;
  isError: boolean;
  text: string;
  data: T | null;
}

export function validateMcpUrl(value: string): string {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && local)) ||
      url.username || url.password || url.search || url.hash) {
    throw new TypeError("Expected an HTTPS MCP URL, or a loopback HTTP URL");
  }
  return url.href;
}

function mapRpcErrorStatus(code: number, message: string): number {
  if (code === -32001) return 401;
  if (code === -32601) return 404;
  if (code === -32000 && message.toLowerCase().includes("rate limit")) return 429;
  return 400;
}

function parseSseRpcEnvelope(raw: string, expectedId: number): Record<string, unknown> {
  const blocks = raw.replace(/\r\n/g, "\n").split("\n\n");
  let fallback: Record<string, unknown> | null = null;
  for (const block of blocks) {
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    const payload = dataLines.join("\n").trim();
    if (!payload) continue;
    try {
      const parsed = JSON.parse(payload) as Record<string, unknown>;
      if (parsed && typeof parsed === "object" && ("result" in parsed || "error" in parsed)) {
        if (parsed.id === expectedId) return parsed;
        fallback = parsed;
      }
    } catch {
      // Ignore non-JSON SSE control/keepalive lines.
    }
  }
  if (!fallback) throw new Error("MCP stream ended without a JSON-RPC response");
  return fallback;
}

export interface McpClientConfig {
  endpoint?: string;
  walletSession?: TokenSource;
  fetch?: typeof fetch;
}

/** Streamable HTTP JSON-RPC 2.0 client for calling any Defiance MCP tool. */
export class McpClient {
  readonly endpoint: string;
  private readonly walletSession?: TokenSource;
  private readonly fetcher: typeof fetch;
  private nextId = 1;

  constructor(config: McpClientConfig = {}) {
    this.endpoint = validateMcpUrl(config.endpoint ?? MCP_URL);
    this.walletSession = config.walletSession;
    this.fetcher = config.fetch ?? globalThis.fetch.bind(globalThis);
  }

  /** Execute any raw MCP JSON-RPC 2.0 method (`tools/list`, `tools/call`, `initialize`, etc.). */
  async rpc<T = unknown>(method: string, params: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
    const cleanMethod = method.trim();
    if (!cleanMethod) throw new TypeError("MCP JSON-RPC method must not be empty");
    const id = this.nextId++;
    const headers = new Headers({
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    });
    const token = typeof this.walletSession === "function" ? await this.walletSession() : this.walletSession;
    if (token) headers.set("Authorization", `Bearer ${token}`);

    const response = await this.fetcher(this.endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id, method: cleanMethod, params }),
      signal,
      redirect: "error",
      cache: "no-store",
    });

    const retryAfter = response.headers.get("retry-after");
    const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
    const raw = await response.text();

    if (!response.ok) {
      let detail: unknown = raw || null;
      try { detail = JSON.parse(raw); } catch { /* plain text error body */ }
      throw new DefianceApiError(response.status, detail, retryAfter, raw);
    }

    const envelope = contentType.includes("text/event-stream")
      ? parseSseRpcEnvelope(raw, id)
      : (JSON.parse(raw) as Record<string, unknown>);

    if (envelope && typeof envelope === "object" && "error" in envelope && envelope.error) {
      const errObj = envelope.error as { code?: number; message?: string };
      const status = mapRpcErrorStatus(
        typeof errObj.code === "number" ? errObj.code : -32000,
        typeof errObj.message === "string" ? errObj.message : "MCP request failed",
      );
      throw new DefianceApiError(status, errObj, retryAfter, raw);
    }
    return (envelope?.result ?? null) as T;
  }

  /** List all tools exposed by the MCP server. */
  async listTools(signal?: AbortSignal): Promise<McpTool[]> {
    const result = await this.rpc<{ tools?: McpTool[] }>("tools/list", {}, signal);
    return Array.isArray(result?.tools) ? result.tools : [];
  }

  /** Call any MCP tool by name and return the full content envelope, decoded text, and parsed JSON. */
  async callRaw<T = unknown>(
    name: string,
    args: Record<string, unknown> = {},
    signal?: AbortSignal,
  ): Promise<McpCallResult<T>> {
    const toolName = name.trim();
    if (!toolName) throw new TypeError("MCP tool name must not be empty");
    const result = await this.rpc<{
      content?: McpContentBlock[];
      structuredContent?: T;
      isError?: boolean;
    }>("tools/call", { name: toolName, arguments: args ?? {} }, signal);

    const content = Array.isArray(result?.content) ? result.content : [];
    const structuredContent = result?.structuredContent;
    const isError = Boolean(result?.isError);
    const text = content
      .filter((block): block is McpContentBlock & { text: string } => block?.type === "text" && typeof block.text === "string")
      .map(block => block.text)
      .join("\n");

    let data: T | null = structuredContent !== undefined ? structuredContent : null;
    if (data === null && text.trim()) {
      try {
        data = JSON.parse(text.trim()) as T;
      } catch {
        data = null;
      }
    }
    return { content, structuredContent, isError, text, data };
  }

  /**
   * Call any MCP tool by name and return its unwrapped JSON result (or string if plain text).
   * Throws `DefianceApiError` if the tool sets `isError: true`.
   */
  async call<T = unknown>(
    name: string,
    args: Record<string, unknown> = {},
    signal?: AbortSignal,
  ): Promise<T> {
    const raw = await this.callRaw<T>(name, args, signal);
    if (raw.isError) {
      const body = raw.data ?? { error: raw.text || "MCP tool returned an error" };
      throw new DefianceApiError(400, body, null, raw.text);
    }
    return (raw.data !== null ? raw.data : raw.text) as T;
  }
}
