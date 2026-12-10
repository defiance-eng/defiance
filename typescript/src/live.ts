/**
 * Fields for the live Studio actions people get wrong most often. Studio previews each action, and the person must
 * approve the preview before anything moves; these checks only catch a malformed request before it is sent.
 */
export type LiveVenue = "hyperliquid" | "lighter" | "polymarket" | "defiance";

export type LiveActionParams =
  | { action: "execute_live"; venue: LiveVenue | "auto"; instrument: string; side: "buy" | "sell"; notionalUsd: number;
      limitPrice?: number; tif?: "Ioc" | "Gtc" | "Alo"; reduceOnly?: boolean; maxNotionalUsd?: number }
  /** `side` is the open position's direction, not the order's. Omit `closeFraction` for a full close. */
  | { action: "close_position"; venue: Exclude<LiveVenue, "defiance">; instrument: string; side: "long" | "short";
      notionalUsd: number; closeFraction?: number }
  | { action: "cancel_live"; venue: Exclude<LiveVenue, "defiance">; instrument: string; orderId: string }
  /** `amountUnits` is USDC with 6 decimals as an integer string; build it with `parseUsdcUnits(12)` → "12000000". */
  | { action: "route_agent_capital"; venue: Exclude<LiveVenue, "defiance">; amountUnits: string };

const venues = new Set(["hyperliquid", "lighter", "polymarket"]);
const positive = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0;

/** Problems with a live action's fields, empty when it may be sent for a preview. */
export function checkLiveAction(params: LiveActionParams): string[] {
  const p = params as Record<string, unknown>, problems: string[] = [];
  const need = (ok: boolean, message: string) => { if (!ok) problems.push(message); };
  const text = (key: string) => typeof p[key] === "string" && (p[key] as string).trim() !== "";
  switch (params.action) {
    case "execute_live":
      need(venues.has(String(p.venue)) || p.venue === "defiance" || p.venue === "auto", "venue must be a live venue or 'auto'");
      need(text("instrument"), "instrument is required, for example 'BTC'");
      need(p.side === "buy" || p.side === "sell", "side must be 'buy' or 'sell'");
      need(positive(p.notionalUsd), "notionalUsd must be a positive number of US dollars");
      need(p.limitPrice === undefined || positive(p.limitPrice), "limitPrice must be positive");
      need(p.maxNotionalUsd === undefined || positive(p.maxNotionalUsd), "maxNotionalUsd must be positive");
      break;
    case "close_position":
      need(venues.has(String(p.venue)), "venue must be hyperliquid, lighter or polymarket (Defiance positions close from their run)");
      need(text("instrument"), "instrument is required");
      need(p.side === "long" || p.side === "short", "side is the open position: 'long' or 'short', not 'buy' or 'sell'");
      need(positive(p.notionalUsd), "notionalUsd must be the position's size in US dollars");
      need(p.closeFraction === undefined || (typeof p.closeFraction === "number" && p.closeFraction >= 0.1 && p.closeFraction <= 1),
        "closeFraction must be from 0.1 to 1; omit it for a full close");
      break;
    case "cancel_live":
      need(venues.has(String(p.venue)), "venue must be hyperliquid, lighter or polymarket");
      need(text("instrument"), "instrument is required: the venue finds the order's market by it");
      need(text("orderId"), "orderId must be a string; write numeric order IDs as strings");
      break;
    case "route_agent_capital":
      need(venues.has(String(p.venue)), "venue must be hyperliquid, lighter or polymarket");
      need(typeof p.amountUnits === "string" && /^[1-9]\d{6,13}$/.test(p.amountUnits) && BigInt(p.amountUnits) <= 1_000_000_000_000n,
        "amountUnits must be USDC with 6 decimals as an integer string from $1 to $1,000,000: parseUsdcUnits(12) gives '12000000'");
      break;
    default:
      problems.push("unknown action");
  }
  return problems;
}

/** The fields to send for a preview. Throws a RangeError naming every problem. */
export function liveActionBody(params: LiveActionParams): Record<string, unknown> {
  const problems = checkLiveAction(params);
  if (problems.length) throw new RangeError(`Invalid ${params.action}: ${problems.join("; ")}`);
  return { ...params };
}

