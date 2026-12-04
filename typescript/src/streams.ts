export interface SseEvent<T = unknown> {
  readonly event: string;
  readonly id?: string;
  readonly retry?: number;
  readonly rawData: string;
  readonly data: T;
}

export type StudioChatChunk<T = unknown> =
  | { readonly kind: 'sse'; readonly event: SseEvent<T> }
  | { readonly kind: 'json'; readonly status: number; readonly data: T };

export class StreamHttpError extends Error {
  readonly status: number;
  readonly body: string;
  readonly retryAfter?: string;

  constructor(status: number, body: string, retryAfter?: string) {
    super(`Stream request failed (${status}): ${body}`);
    this.name = 'StreamHttpError';
    this.status = status;
    this.body = body;
    this.retryAfter = retryAfter;
  }
}

/**
 * Parse a Web ReadableStream of UTF-8 Server-Sent Events frames.
 * Handles CR, LF, and CRLF split across arbitrary chunk boundaries, plus EOF.
 */
export async function* parseSseStream<T = unknown>(
  body: ReadableStream<Uint8Array>,
  parseJson = true,
): AsyncGenerator<SseEvent<T>, void, void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let pendingCr = false;

  let eventName = 'message';
  let eventId: string | undefined;
  let retry: number | undefined;
  let dataLines: string[] = [];

  const flush = (): SseEvent<T> | null => {
    if (dataLines.length === 0) {
      eventName = 'message';
      return null;
    }
    const rawData = dataLines.join('\n');
    let parsed: unknown = rawData;
    if (parseJson) {
      try {
        parsed = JSON.parse(rawData);
      } catch {
        parsed = rawData;
      }
    }
    const out: SseEvent<T> = {
      event: eventName,
      ...(eventId !== undefined ? { id: eventId } : {}),
      ...(retry !== undefined ? { retry } : {}),
      rawData,
      data: parsed as T,
    };
    eventName = 'message';
    dataLines = [];
    return out;
  };

  const processLine = (line: string): SseEvent<T> | null => {
    if (line === '') return flush();
    if (line.startsWith(':')) return null;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    const rawVal = colon === -1 ? '' : line.slice(colon + 1);
    const val = rawVal.startsWith(' ') ? rawVal.slice(1) : rawVal;
    if (field === 'event') eventName = val || 'message';
    else if (field === 'data') dataLines.push(val);
    else if (field === 'id' && !val.includes('\0')) eventId = val;
    else if (field === 'retry' && /^\d+$/.test(val)) retry = Number(val);
    return null;
  };

  const consumeChunk = function* (chunk: string): Generator<SseEvent<T>, void, void> {
    let text = chunk;
    if (pendingCr) {
      pendingCr = false;
      if (text.startsWith('\n')) {
        text = text.slice(1);
      }
    }
    let start = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '\n' || ch === '\r') {
        const line = buffer + text.slice(start, i);
        buffer = '';
        const evt = processLine(line);
        if (evt) yield evt;
        if (ch === '\r') {
          if (i + 1 < text.length) {
            if (text[i + 1] === '\n') i++;
          } else {
            pendingCr = true;
          }
        }
        start = i + 1;
      }
    }
    if (start < text.length) {
      buffer += text.slice(start);
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const decoded = decoder.decode(value, { stream: true });
      if (decoded.length > 0) {
        yield* consumeChunk(decoded);
      }
    }
    const remaining = decoder.decode();
    if (remaining.length > 0) {
      yield* consumeChunk(remaining);
    }
    if (buffer.length > 0) {
      const evt = processLine(buffer);
      buffer = '';
      if (evt) yield evt;
    }
    const tail = flush();
    if (tail) yield tail;
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export interface CoreStreamOptions {
  bearerToken: string;
  baseUrl?: string;
  origin?: string;
  signal?: AbortSignal;
  fetch?: typeof globalThis.fetch;
}

export interface AccountStreamOptions extends CoreStreamOptions {
  /** Include LP vault state in each snapshot frame (default true on server). */
  vault?: boolean;
  /** Include extended portfolio data in each snapshot frame (default false on server). */
  portfolio?: boolean;
}

export interface DeeStreamEventPayload {
  state: Record<string, unknown>;
  events: Array<{
    seq: number;
    at: string;
    kind: string;
    detail: unknown;
  }>;
}

async function openResponse(
  url: string,
  init: RequestInit,
  fetcher: typeof globalThis.fetch,
): Promise<Response> {
  const res = await fetcher(url, init);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new StreamHttpError(res.status, text, res.headers.get('retry-after') ?? undefined);
  }
  return res;
}

/** Subscribe to Core `GET /v1/account/stream` SSE updates (max 5 minutes per connection). */
export async function* streamAccount<T = Record<string, unknown>>(
  options: AccountStreamOptions,
): AsyncGenerator<SseEvent<T>, void, void> {
  const base = (options.baseUrl ?? 'https://api.defiance.so').replace(/\/$/, '');
  const origin = options.origin ?? 'https://defiance.so';
  const fetcher = options.fetch ?? globalThis.fetch;
  const url = new URL(`${base}/v1/account/stream`);
  if (options.vault !== undefined) url.searchParams.set('vault', String(options.vault));
  if (options.portfolio !== undefined) url.searchParams.set('portfolio', String(options.portfolio));

  const res = await openResponse(
    url.toString(),
    {
      method: 'GET',
      headers: {
        Origin: origin,
        Authorization: `Bearer ${options.bearerToken}`,
        Accept: 'text/event-stream',
      },
      signal: options.signal,
    },
    fetcher,
  );
  if (!res.body) throw new Error('Account SSE response had no body stream');
  yield* parseSseStream<T>(res.body, true);
}

/** Subscribe to Core `GET /v1/dee/stream` SSE updates (X-login wallets; max 5 minutes per connection). */
export async function* streamDee(
  options: CoreStreamOptions,
): AsyncGenerator<SseEvent<DeeStreamEventPayload>, void, void> {
  const base = (options.baseUrl ?? 'https://api.defiance.so').replace(/\/$/, '');
  const origin = options.origin ?? 'https://defiance.so';
  const fetcher = options.fetch ?? globalThis.fetch;

  const res = await openResponse(
    `${base}/v1/dee/stream`,
    {
      method: 'GET',
      headers: {
        Origin: origin,
        Authorization: `Bearer ${options.bearerToken}`,
        Accept: 'text/event-stream',
      },
      signal: options.signal,
    },
    fetcher,
  );
  if (!res.body) throw new Error('Dee SSE response had no body stream');
  yield* parseSseStream<DeeStreamEventPayload>(res.body, true);
}

export interface StudioChatStreamOptions {
  prompt: string;
  history?: Array<{ role: 'user' | 'dee'; text: string }>;
  graph?: Record<string, unknown> | null;
  report?: Record<string, unknown> | null;
  bearerToken?: string;
  baseUrl?: string;
  origin?: string;
  /** Set false to request async JSON job creation instead of `?stream=1`. Defaults to true. */
  stream?: boolean;
  signal?: AbortSignal;
  fetch?: typeof globalThis.fetch;
}

/**
 * Call `POST /api/dee/studio-chat/` and distinguish SSE streams from JSON async job responses
 * (for example when buffered hosting returns a `{ jobId }` JSON payload instead of `text/event-stream`).
 */
export async function* streamStudioChat<T = unknown>(
  options: StudioChatStreamOptions,
): AsyncGenerator<StudioChatChunk<T>, void, void> {
  const base = (options.baseUrl ?? 'https://defiance.so').replace(/\/$/, '');
  const origin = options.origin ?? 'https://defiance.so';
  const fetcher = options.fetch ?? globalThis.fetch;
  const wantStream = options.stream !== false;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: wantStream ? 'text/event-stream, application/json' : 'application/json',
    Origin: origin,
  };
  if (options.bearerToken) {
    headers.Authorization = `Bearer ${options.bearerToken}`;
  }
  const url = wantStream ? `${base}/api/dee/studio-chat/?stream=1` : `${base}/api/dee/studio-chat/`;
  const res = await openResponse(
    url,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt: options.prompt,
        ...(options.history ? { history: options.history } : {}),
        ...(options.graph !== undefined ? { graph: options.graph } : {}),
        ...(options.report !== undefined ? { report: options.report } : {}),
      }),
      signal: options.signal,
    },
    fetcher,
  );
  const media = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
  if (media === 'text/event-stream') {
    if (!res.body) throw new Error('Studio chat SSE response had no body stream');
    for await (const event of parseSseStream<T>(res.body, true)) {
      yield { kind: 'sse', event };
    }
    return;
  }
  const data = (await res.json()) as T;
  yield { kind: 'json', status: res.status, data };
}
