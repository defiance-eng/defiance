import type { StudioClient } from "./client.js";
import type { components as StudioModels } from "./generated/studio.js";

type StudioSchema = StudioModels["schemas"];

const SAFE_REPORT_ID = /^[A-Za-z0-9._-]{1,120}$/;

export interface StrategyChatEditInput {
  strategyId: string;
  prompt: string;
  /** Must be paired with an `aiModel` from Studio's `AI_MODEL_OPTIONS` or both are ignored by Studio. */
  aiProvider?: string;
  aiModel?: string;
  /** Round-trip fee assumption in bps (`0..500`). */
  costBps?: number;
  /** Attach a `replayJob` on the created/edited version (submitted on the first `replayStatus` call). */
  requestReplay?: boolean;
}

export interface StrategyRunBacktestInput {
  strategyId: string;
  /** Optional replay instruction (Studio defaults to `"Backtest the last 48 hours"` when omitted). */
  prompt?: string;
  /** Must be paired with an `aiModel` from Studio's `AI_MODEL_OPTIONS` or both are ignored by Studio. */
  aiProvider?: string;
  aiModel?: string;
  /** Round-trip fee assumption in bps (`0..500`). */
  costBps?: number;
  requestReplay?: boolean;
}

export interface StrategyCompareOptions {
  leftVersion?: string;
  rightVersion?: string;
}

export interface StrategyReplayWaitOptions {
  timeoutMs?: number;
  pollMs?: number;
  signal?: AbortSignal;
}

export interface TestedSaveInput {
  jobId: string;
  /** First saved job's UUIDv4 to append a descended version under an existing tested strategy. */
  strategyId?: string;
  /** Optional label (max 80 characters). */
  name?: string;
}

export interface StrategyWorkspace {
  strategies: Array<Record<string, unknown>>;
  marketplace: Array<Record<string, unknown>>;
  pods?: Array<Record<string, unknown>>;
}

export interface StrategyShelf {
  strategies: Array<Record<string, unknown>> | null;
}

export interface StrategyDraftResult {
  strategy: Record<string, unknown>;
  strategies: Array<Record<string, unknown>>;
  marketplace: Array<Record<string, unknown>>;
  pods?: Array<Record<string, unknown>>;
}

export interface StrategyEditResult {
  strategy: Record<string, unknown>;
  reply: string;
  focusTab?: string;
  ledgerFilter?: string;
  createdVersion?: Record<string, unknown>;
  startedRun?: Record<string, unknown>;
  publishedListing?: Record<string, unknown>;
  proposals?: Array<Record<string, unknown>>;
  nextExperiments?: Array<Record<string, unknown>>;
  strategies: Array<Record<string, unknown>>;
  marketplace: Array<Record<string, unknown>>;
}

export type StrategyReplayStatusResult =
  | {
      status: "done";
      report: Record<string, unknown>;
      version: string;
      jobId: string;
    }
  | {
      status: string;
      detail?: string;
    };

export interface StrategyCompareResult {
  left: Record<string, unknown>;
  right: Record<string, unknown>;
  diff: Array<Record<string, unknown>>;
}

export interface TestedSaveResult {
  version: StudioSchema["TestedVersion"];
}

export interface TestedListResult {
  strategies: StudioSchema["TestedStrategy"][];
  next: number | null;
}

export interface TestedReadResult {
  strategy: StudioSchema["TestedStrategy"];
}

export interface TestedDeleteResult {
  ok: boolean;
  id: string;
}

/** How long a write can stay invisible to a read: Studio caches the workspace for up to 15 seconds. */
const REPLAY_SETTLE_MS = 16_000;

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(done, ms);
    function done() {
      signal?.removeEventListener("abort", stop);
      resolve();
    }
    function stop() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener("abort", stop, { once: true });
  });
}

/**
 * Saved-strategy workspace, versioned backtests, tested-strategy storage, and standalone HTML reports.
 * All operations require a wallet session (`Authorization: Bearer ...` and `Origin`).
 */
export class StrategiesClient {
  constructor(private readonly studio: StudioClient) {}

  /** Read the account's full strategy workspace (`GET /api/dee/strategies/`). */
  async workspace(signal?: AbortSignal): Promise<StrategyWorkspace> {
    return (await this.studio.request("GET", "/api/dee/strategies/", { signal })) as StrategyWorkspace;
  }

  /** Read only the account's saved strategy shelf (`GET /api/dee/strategies/?view=shelf`). */
  async shelf(signal?: AbortSignal): Promise<StrategyShelf> {
    return (await this.studio.request("GET", "/api/dee/strategies/", {
      query: { view: "shelf" },
      signal,
    })) as StrategyShelf;
  }

  /** Create a new owned strategy draft from a prompt (`POST /api/dee/strategies/`, `create_draft`). */
  async createDraft(prompt: string, signal?: AbortSignal): Promise<StrategyDraftResult> {
    return (await this.studio.request("POST", "/api/dee/strategies/", {
      body: { action: "create_draft", prompt },
      signal,
    })) as unknown as StrategyDraftResult;
  }

  /**
   * Edit an existing strategy with a chat prompt (`chat_edit`). When `requestReplay` is true and a
   * version is created or requests a replay, Studio attaches `replayJob` without submitting it yet;
   * call `replayStatus` or `waitForReplay` to submit and poll.
   */
  async chatEdit(input: StrategyChatEditInput, signal?: AbortSignal): Promise<StrategyEditResult> {
    return (await this.studio.request("POST", "/api/dee/strategies/", {
      body: {
        action: "chat_edit",
        strategyId: input.strategyId,
        prompt: input.prompt,
        ...(input.aiProvider !== undefined ? { aiProvider: input.aiProvider } : {}),
        ...(input.aiModel !== undefined ? { aiModel: input.aiModel } : {}),
        ...(input.costBps !== undefined ? { costBps: input.costBps } : {}),
        ...(input.requestReplay !== undefined ? { requestReplay: input.requestReplay } : {}),
      },
      signal,
    })) as unknown as StrategyEditResult;
  }

  /**
   * Prepare a versioned backtest (`run_backtest`) by attaching a `replayJob` to the active version.
   * Studio submits the job lazily on the first `replayStatus` / `waitForReplay` call.
   */
  async runBacktest(input: StrategyRunBacktestInput, signal?: AbortSignal): Promise<StrategyEditResult> {
    return (await this.studio.request("POST", "/api/dee/strategies/", {
      body: {
        action: "run_backtest",
        strategyId: input.strategyId,
        ...(input.prompt !== undefined ? { prompt: input.prompt } : {}),
        ...(input.aiProvider !== undefined ? { aiProvider: input.aiProvider } : {}),
        ...(input.aiModel !== undefined ? { aiModel: input.aiModel } : {}),
        ...(input.costBps !== undefined ? { costBps: input.costBps } : {}),
        ...(input.requestReplay !== undefined ? { requestReplay: input.requestReplay } : {}),
      },
      signal,
    })) as unknown as StrategyEditResult;
  }

  /**
   * Read the replay status for a strategy version (`strategy_replay_status`). On the first call for
   * a newly attached `replayJob`, Studio submits the job to the research worker queue.
   */
  async replayStatus(
    strategyId: string,
    version: string,
    signal?: AbortSignal,
  ): Promise<StrategyReplayStatusResult> {
    return (await this.studio.request("POST", "/api/dee/strategies/", {
      body: { action: "strategy_replay_status", strategyId, version },
      signal,
    })) as StrategyReplayStatusResult;
  }

  /**
   * Submit (if not yet queued) and poll `strategy_replay_status` until the job is no longer queued.
   * Returns the last status read, which may still be `queued` if `timeoutMs` (default 120 s) elapses.
   */
  async waitForReplay(
    strategyId: string,
    version: string,
    options: StrategyReplayWaitOptions = {},
  ): Promise<StrategyReplayStatusResult> {
    const deadline = Date.now() + Math.max(0, options.timeoutMs ?? 120_000);
    const pollMs = Math.max(250, options.pollMs ?? 1500);
    const settleBy = Date.now() + REPLAY_SETTLE_MS;
    // Studio reads the workspace through a short cache, so a replay queued a moment ago can read as
    // missing (HTTP 404). Keep asking for a few seconds before treating that as final.
    const read = async (): Promise<StrategyReplayStatusResult> => {
      for (;;) {
        try {
          return await this.replayStatus(strategyId, version, options.signal);
        } catch (error) {
          const status = (error as { status?: unknown } | null)?.status;
          if (status !== 404 || Date.now() + pollMs > Math.min(settleBy, deadline)) throw error;
          await sleepAbortable(pollMs, options.signal);
        }
      }
    };
    let current = await read();
    while (current.status === "queued" && Date.now() + pollMs <= deadline) {
      await sleepAbortable(pollMs, options.signal);
      current = await read();
    }
    return current;
  }

  /** Compare two versions of a strategy (`compare_versions`; defaults to first vs latest). */
  async compareVersions(
    strategyId: string,
    options: StrategyCompareOptions = {},
    signal?: AbortSignal,
  ): Promise<StrategyCompareResult> {
    return (await this.studio.request("POST", "/api/dee/strategies/", {
      body: {
        action: "compare_versions",
        strategyId,
        ...(options.leftVersion !== undefined ? { leftVersion: options.leftVersion } : {}),
        ...(options.rightVersion !== undefined ? { rightVersion: options.rightVersion } : {}),
      },
      signal,
    })) as unknown as StrategyCompareResult;
  }

  /**
   * Fetch the standalone sandboxed HTML report (`GET /api/dee/strategies/report/?id=...`).
   * Accepts a report id, `<strategyId>`, or `<strategyId>-<version>` matching `^[A-Za-z0-9._-]{1,120}$`.
   */
  async reportHtml(id: string, signal?: AbortSignal): Promise<string> {
    if (!SAFE_REPORT_ID.test(id)) {
      throw new TypeError("Invalid strategy report id: expected 1..120 characters from [A-Za-z0-9._-]");
    }
    return (await this.studio.request("GET", "/api/dee/strategies/report/", {
      query: { id },
      accept: "text/html",
      signal,
    })) as string;
  }

  /** Save a completed backtest job under the signed-in wallet (`POST /api/dee/tested/`, `save`). */
  async saveTested(input: TestedSaveInput, signal?: AbortSignal): Promise<TestedSaveResult> {
    return (await this.studio.request("POST", "/api/dee/tested/", {
      body: {
        action: "save",
        jobId: input.jobId,
        ...(input.strategyId !== undefined ? { strategyId: input.strategyId } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
      },
      signal,
    })) as TestedSaveResult;
  }

  /** List up to 24 saved tested strategies starting at `after` (`POST /api/dee/tested/`, `list`). */
  async listTested(after?: number, signal?: AbortSignal): Promise<TestedListResult> {
    if (after !== undefined && (!Number.isInteger(after) || after < 0)) {
      throw new RangeError("after must be a non-negative integer");
    }
    return (await this.studio.request("POST", "/api/dee/tested/", {
      body: {
        action: "list",
        ...(after !== undefined ? { after } : {}),
      },
      signal,
    })) as TestedListResult;
  }

  /** Read one saved tested strategy and up to 200 history steps (`POST /api/dee/tested/`, `read`). */
  async readTested(strategyId: string, signal?: AbortSignal): Promise<TestedReadResult> {
    return (await this.studio.request("POST", "/api/dee/tested/", {
      body: { action: "read", strategyId },
      signal,
    })) as TestedReadResult;
  }

  /** Delete a saved tested strategy (`POST /api/dee/tested/`, `delete`, idempotent). */
  async deleteTested(strategyId: string, signal?: AbortSignal): Promise<TestedDeleteResult> {
    return (await this.studio.request("POST", "/api/dee/tested/", {
      body: { action: "delete", strategyId },
      signal,
    })) as TestedDeleteResult;
  }
}
