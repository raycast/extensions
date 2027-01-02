import { formatClock } from "./format.ts";
import type { RefreshOutcome } from "./usage-cache.ts";

const ERROR_TEXT: Record<string, string> = {
  rate_limited: "rate limited",
  network_error: "offline",
  server_error: "having server problems",
  unauthorized: "sign-in expired",
  missing_scope: "needs a new sign-in",
};

/** "Rate limited, showing 5:02 PM": why one agent's numbers are older than the refresh. */
export function heldBackStatus(heldBack: { type: string }, since: number | undefined): string {
  const reason = ERROR_TEXT[heldBack.type] ?? "unavailable";
  const shown = `${reason[0].toUpperCase()}${reason.slice(1)}`;
  return since ? `${shown}, showing ${formatClock(since)}` : shown;
}

/** "Claude Code rate limited, showing 5:02 PM": the same, among other agents. */
export function heldBackNote(name: string, heldBack: { type: string; since: number }): string {
  return `${name} ${ERROR_TEXT[heldBack.type] ?? "unavailable"}, showing ${formatClock(heldBack.since)}`;
}

/**
 * The toast after a manual refresh: plain success when every agent answered, otherwise which
 * agents kept earlier numbers and which failed. Agents that aren't set up are left out.
 */
export function refreshSummary(results: { name: string; outcome: RefreshOutcome }[]): {
  ok: boolean;
  title: string;
  message?: string;
} {
  const failed = results.flatMap(({ name, outcome }) =>
    outcome.error ? [`${name} ${ERROR_TEXT[outcome.error.type] ?? "failed"}`] : [],
  );
  const held = results.flatMap(({ name, outcome }) => (outcome.heldBack ? [heldBackNote(name, outcome.heldBack)] : []));
  if (!failed.length && !held.length) return { ok: true, title: "Refreshed" };
  return {
    ok: failed.length === 0,
    title: failed.length ? "Some agents didn't refresh" : "Refreshed, with older numbers",
    message: [...failed, ...held].join(" · "),
  };
}

/**
 * Runs each refresh once, at the same time, and names what it found. Rows that share a refresh
 * (every account of one agent) are refreshed once, under the first row's name.
 */
export async function refreshEach(
  entries: { refresh: () => Promise<RefreshOutcome>; name: string }[],
): Promise<{ name: string; outcome: RefreshOutcome }[]> {
  const unique = new Map<() => Promise<RefreshOutcome>, string>();
  for (const { refresh, name } of entries) if (!unique.has(refresh)) unique.set(refresh, name);
  return Promise.all([...unique].map(async ([refresh, name]) => ({ name, outcome: await refresh() })));
}
