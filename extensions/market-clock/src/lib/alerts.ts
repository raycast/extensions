import { MarketEntry } from "./markets";
import { StatusKind } from "./schedule";

/** What the previous check saw: each market's status kind, and when. */
export interface AlertState {
  checkedAt: number;
  kinds: Record<string, StatusKind>;
}

/** A gap longer than this (sleep, background refresh off) means transitions are stale: record, don't alert. */
export const STALE_AFTER_MS = 5 * 60 * 1000;

export interface SessionOpening {
  id: string;
  name: string;
  kind: Exclude<StatusKind, "closed">;
  label: string;
}

/** Markets whose session started since the last check, and the state to store for the next one. */
/** Which session starts to alert on: regular opens only, or every session including extended hours. */
export type AlertScope = "regular" | "all";

export function sessionOpenings(
  previous: AlertState | undefined,
  entries: MarketEntry[],
  now: Date,
  scope: AlertScope = "regular",
): { openings: SessionOpening[]; next: AlertState } {
  const kinds: Record<string, StatusKind> = {};
  for (const { market, status } of entries) kinds[market.id] = status.kind;
  const next = { checkedAt: now.getTime(), kinds };

  const fresh = previous && now.getTime() - previous.checkedAt <= STALE_AFTER_MS;
  if (!fresh) return { openings: [], next };

  const openings: SessionOpening[] = [];
  for (const { market, status } of entries) {
    const before = previous.kinds[market.id];
    if (!before || status.kind === "closed" || status.kind === before) continue;
    if (scope === "regular" && status.kind !== "regular") continue;
    openings.push({ id: market.id, name: market.shortName, kind: status.kind, label: status.label });
  }
  return { openings, next };
}

const SESSION_NAME: Record<SessionOpening["kind"], string> = {
  pre: "pre-market",
  regular: "regular session",
  post: "after-hours",
  overnight: "overnight session",
};

/** "NSE regular session opened", "NYSE pre-market opened · LSE regular session opened" */
export function openingMessage(openings: SessionOpening[]): string | undefined {
  if (!openings.length) return undefined;
  return openings.map((o) => `${o.name} ${SESSION_NAME[o.kind]} opened`).join(" · ");
}
