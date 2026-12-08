import type { EndpointClient, StudioClient } from "./client.js";
import type { components as CoreModels, paths as CorePaths } from "./generated/core.js";
import type { components as StudioModels } from "./generated/studio.js";

type CoreSchema = CoreModels["schemas"];

/** A plan as the venue accepts it on replay and on a start command. */
export type DeePlan = CoreSchema["DeePlan"];

/**
 * A market Dee can trade. Dee's chat reads `maxLeverage` on forward markets; the venue accepts only
 * the other four fields, so `corePlan` removes it before a plan goes to the venue.
 */
export type DeeMarket = CoreSchema["DeeMarket"] & { maxLeverage?: number };

export interface DeeChatTurn {
  role: "user" | "assistant";
  text: string;
}

export interface DeeChatInput {
  /** The message for Dee, in plain words. */
  text: string;
  /** Earlier turns, oldest first. `assistant` is Dee. Dee reads the last 12. */
  history?: DeeChatTurn[];
  /** The account's Dee state. Read from the venue when omitted; pass `null` to send none. */
  state?: unknown;
  /** The markets Dee may trade. Loaded with `markets()` when omitted. */
  markets?: DeeMarket[];
  /** Dee cash in USDC base units. Taken from the state when omitted. */
  available?: string;
}

/**
 * Dee's answer. A `plan`, `size`, `control`, `remember` or `forget` is a proposal for the person:
 * nothing is applied until a command is sent to the venue.
 */
export type DeeChatReply = {
  reply: string;
  plan?: DeePlan & { market: DeeMarket };
  size?: { min: string; max: string };
  control?: "pause" | "resume" | "stop";
  remember?: string;
  forget?: string;
};

/**
 * A command for Dee. `start` begins a run with real funds; `stop` ends the run and sells what it
 * holds. Reuse the same `id` to resend a command or to read its status; a missing `id` gets a new UUID.
 */
export type DeeCommandInput =
  | { id?: string; kind: "start"; plan: DeePlan }
  | { id?: string; kind: "pause" | "resume" | "stop" }
  | { id?: string; kind: "resize"; size: { min: string; max: string } }
  | { id?: string; kind: "permit"; permit: CoreSchema["DeePermit"] }
  | { id?: string; kind: "remember"; note: { id?: string | null; text: string; source?: "chat" | "person" } }
  | { id?: string; kind: "forget"; note: { id: string } };

export interface DeeCommandResult {
  id: string;
  status: "queued" | "applied" | "rejected";
  reason?: string | null;
}

/** Dee buys new X posts through this one fixed market. */
export const DEE_VIEWS_MARKET: DeeMarket = { kind: "views", product: "solo", marketId: "new", name: "New posts" };

const MARKETS_TTL_MS = 60_000;
/** Dee's chat reads at most 40 markets. */
const MAX_MARKETS = 40;
const INDEX_BATCH = 16;
const CATALOGUE_PAGES = 5;
const UINT18 = /^\d{1,18}$/;

/** A market's attention share as a sortable number; anything that is not a finite number sorts last. */
function share(market: Record<string, unknown>): number {
  return typeof market.share === "number" && Number.isFinite(market.share) ? market.share : 0;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** The plan with its market reduced to the four fields the venue accepts. */
export function corePlan<P extends { market: CoreSchema["DeeMarket"] }>(plan: P): P {
  const { kind, product, marketId, name } = plan.market;
  return { ...plan, market: { kind, product, marketId, name } };
}

/** Dee, the autotrade agent: its state and runs on the venue, its chat on the site, and plan replay. */
export class DeeClient {
  private cached: { at: number; markets: DeeMarket[] } | undefined;

  constructor(
    private readonly core: EndpointClient<CorePaths>,
    private readonly studio: StudioClient,
  ) {}

  /** Whether Dee is on, its permit, limits and cash, and the live run. Needs a wallet session. */
  state(signal?: AbortSignal) {
    return this.core.request("GET", "/v1/dee", { signal });
  }

  /** The last 20 finished runs, newest first. */
  runs(signal?: AbortSignal) {
    return this.core.request("GET", "/v1/dee/runs", { signal });
  }

  runTrades(runId: string, signal?: AbortSignal) {
    return this.core.request("GET", "/v1/dee/runs/{id}/trades", { path: { id: runId }, signal });
  }

  runEvents(runId: string, after?: number, signal?: AbortSignal) {
    return this.core.request("GET", "/v1/dee/runs/{id}/events", {
      path: { id: runId },
      ...(after !== undefined ? { query: { after } } : {}),
      signal,
    });
  }

  /**
   * The markets Dee may trade, in the order defiance.so offers them: the attention board's buyable
   * daily contracts by share, the forward markets open for trading, and new X posts. Public data;
   * the list is kept for a minute.
   */
  async markets(signal?: AbortSignal): Promise<DeeMarket[]> {
    if (this.cached && Date.now() - this.cached.at < MARKETS_TTL_MS) return this.cached.markets.map((market) => ({ ...market }));
    const [board, products] = await Promise.all([
      this.core.request("GET", "/v1/games/mindshare/attention", { signal }),
      this.forwardProducts(signal),
    ]);

    const mindshare: DeeMarket[] = [];
    const boardMarkets = record(board)?.markets;
    if (Array.isArray(boardMarkets)) {
      const buyable = boardMarkets
        .map(record)
        .filter((m): m is Record<string, unknown> => m !== null && m.kind === "attention-linear-daily-v1" && m.buyable === true)
        .sort((a, b) => share(b) - share(a));
      for (const market of buyable) {
        const topic = Array.isArray(market.topics) ? record(market.topics[0]) : null;
        const name = [market.displayName, topic?.name, market.a].find((n): n is string => typeof n === "string" && n !== "");
        if (typeof market.id === "string" && name) {
          mindshare.push({ kind: "mindshare", product: "attention", marketId: market.id, name });
        }
      }
    }

    const compute: DeeMarket[] = [];
    for (let at = 0; at < products.length; at += INDEX_BATCH) {
      const quotes = await this.core.request("GET", "/v1/indices", {
        query: { products: products.slice(at, at + INDEX_BATCH).join(",") },
        signal,
      });
      const items = record(quotes)?.items;
      for (const item of Array.isArray(items) ? items.map(record) : []) {
        if (!item || item.tradingEnabled !== true || item.status !== "ready") continue;
        if (typeof item.product !== "string" || typeof item.id !== "string" || typeof item.name !== "string") continue;
        compute.push({
          kind: "compute",
          product: item.product,
          marketId: item.id,
          name: item.name,
          ...(typeof item.maxLeverage === "number" && Number.isFinite(item.maxLeverage) ? { maxLeverage: item.maxLeverage } : {}),
        });
      }
    }

    const markets = [
      ...mindshare.slice(0, 2),
      { ...DEE_VIEWS_MARKET },
      ...compute.slice(0, 1),
      ...mindshare.slice(2),
      ...compute.slice(1),
    ].slice(0, MAX_MARKETS);
    this.cached = { at: Date.now(), markets };
    // Callers get their own copies: changing one must not change the kept list.
    return markets.map((market) => ({ ...market }));
  }

  private async forwardProducts(signal?: AbortSignal): Promise<string[]> {
    const found = new Set<string>();
    let cursor: string | undefined;
    // The catalogue is small; the page cap only bounds a response that never ends.
    for (let page = 0; page < CATALOGUE_PAGES; page += 1) {
      const list = await this.core.request("GET", "/v1/markets", {
        query: { category: "ai", type: "directional", limit: 48, ...(cursor ? { cursor } : {}) },
        signal,
      });
      for (const item of list.items) found.add(item.product);
      if (!list.nextCursor) break;
      cursor = list.nextCursor;
    }
    return [...found];
  }

  /**
   * Sends a message to Dee with the context defiance.so sends: the account's Dee state and the
   * markets Dee may trade. Needs a wallet session for an account Dee is open to (HTTP 403 otherwise)
   * and uses one of the account's chat messages. Nothing is applied: see `DeeChatReply`.
   */
  async chat(input: DeeChatInput, signal?: AbortSignal): Promise<DeeChatReply> {
    // State first: a refused session ends here, before the market reads.
    const state = input.state === undefined ? await this.state(signal) : input.state;
    const markets = input.markets ?? (await this.markets(signal));
    const cash = record(state)?.cash;
    const available = input.available ?? (typeof cash === "string" && UINT18.test(cash) ? cash : undefined);
    const body = {
      text: input.text,
      markets,
      state: state ?? null,
      ...(input.history?.length ? { history: input.history } : {}),
      ...(available !== undefined ? { available } : {}),
    } as StudioModels["schemas"]["ChatBody"];
    return (await this.studio.request("POST", "/api/dee/chat/", { body, signal })) as DeeChatReply;
  }

  /**
   * Queues a command for Dee on the venue. The venue answers `queued` at once and applies commands in
   * order within a second or two; send the same command with the same `id` again to read whether it
   * was applied or rejected. This changes the account: get the person's approval first.
   */
  async command(command: DeeCommandInput, signal?: AbortSignal): Promise<DeeCommandResult> {
    const id = command.id ?? globalThis.crypto.randomUUID();
    const body = (
      command.kind === "start"
        ? { id, kind: command.kind, plan: corePlan(command.plan) }
        : command.kind === "remember"
          ? { id, kind: command.kind, note: { ...command.note, source: command.note.source ?? "person" } }
          : { ...command, id }
    ) as CoreSchema["DeeCommand"];
    return (await this.core.request("POST", "/v1/dee/commands", { body, signal })) as unknown as DeeCommandResult;
  }

  /**
   * What a plan would have done over the last day of prices Dee recorded, with its cost per round
   * and per day. It starts nothing. Accepts a plan as Dee's chat proposed it.
   */
  replay(plan: DeePlan, signal?: AbortSignal) {
    return this.core.request("POST", "/v1/dee/replay", { body: { plan: corePlan(plan) }, signal });
  }
}
