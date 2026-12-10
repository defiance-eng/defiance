/** What a caller can do about a refused request: the API body alone often does not say. */
export interface ErrorAdvice {
  /** A short instruction, or undefined when the reply already explains itself. */
  hint?: string;
  /** Milliseconds to wait before retrying, from Retry-After; undefined when the server sent none. */
  retryAfterMs?: number;
}

/** Retry-After as milliseconds: a number of seconds or an HTTP date. */
export function retryAfterMilliseconds(value: string | null | undefined, now = Date.now()): number | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  if (/^\d+$/.test(text)) return Number(text) * 1000;
  const date = Date.parse(text);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

function bodyCode(body: unknown): string | undefined {
  const code = body && typeof body === "object" ? (body as { code?: unknown }).code : undefined;
  return typeof code === "string" ? code : undefined;
}

/** True for a reply that names no reason: Studio answered some refusals with a bare `{}` before Dec 10, 2026. */
export function isEmptyErrorBody(body: unknown): boolean {
  if (body === null || body === undefined) return true;
  if (typeof body === "string") return body.trim() === "";
  return typeof body === "object" && !Array.isArray(body) && Object.keys(body).length === 0;
}

export function errorAdvice(status: number, body: unknown, retryAfter: string | null | undefined): ErrorAdvice {
  const retryAfterMs = retryAfterMilliseconds(retryAfter);
  const wait = retryAfterMs === undefined ? "about a minute" : `${Math.max(1, Math.ceil(retryAfterMs / 1000))} seconds`;
  const code = bodyCode(body);
  let hint: string | undefined;
  if (status === 401) {
    hint = code === "ai_sign_in"
      ? "The guest allowance for this Studio research feature is used up. Use a wallet session to continue."
      : "This request needs a valid wallet session. It is missing, expired (sessions last 7 days) or was opened for a different origin.";
  } else if (status === 429) {
    hint = code === "daily_limit" || code === "daily_budget_exceeded"
      ? "The daily limit is used up; it resets at 00:00 UTC."
      : `Rate limited. Wait ${wait} before retrying, and space out further calls; guests have lower limits than a wallet session.`;
  } else if (isEmptyErrorBody(body)) {
    if (status === 502 || status === 503 || status === 504) {
      hint = `The service was busy or the request too heavy, and it gave no reason. Retry in ${wait}; for a backtest, a shorter window or fewer markets also helps.`;
    } else if (status === 400 || status === 422) {
      hint = "The API refused the request without a reason. For a FlowGraph, check each node type against the flow catalog and that edges join an 'out' port to an 'in' port.";
    }
  }
  return { ...(hint ? { hint } : {}), ...(retryAfterMs !== undefined ? { retryAfterMs } : {}) };
}
