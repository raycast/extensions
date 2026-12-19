/**
 * Claude and Codex submenus in the menu bar, mirroring their usage cards: an account · plan header,
 * then Session / Weekly / model rows and Limit resets. Pure — runs under `node --test`.
 */

import type { ClaudeRateWindow, ClaudeUsage } from "../claude/types.ts";
import { codexResetsIn, type CodexRateLimitWindow, type CodexUsage } from "../codex/types.ts";
import { formatDuration, liveResetsIn } from "./format.ts";
import { activeResetExpiries, formatResetCount, nextResetCountdown, resetTone } from "./limit-resets.ts";
import type { ResetTone } from "./limit-resets.ts";
import { toDisplayPercent } from "./percentage-display.ts";
import type { PercentageDisplayMode } from "./percentage-display.ts";
import { displayLabel } from "./usage-card.ts";
import type { UsageCard } from "./usage-card.ts";

export interface MenuBarRateWindow {
  label: string;
  percentageRemaining: number;
  resetsIn: string | null;
}

export interface MenuBarRateLimits {
  account?: string;
  plan?: string;
  windows: MenuBarRateWindow[];
  /** Manual limit resets the account can claim, with the countdown to the soonest expiry. */
  limitResets?: { count: number; expiresIn?: string; tone?: ResetTone };
}

/** One submenu row: a quota window (pie icon from `percentageRemaining`) or the Limit resets count. */
export interface MenuBarRateRow {
  title: string;
  subtitle?: string;
  percentageRemaining?: number;
  tone?: ResetTone;
}

const EMPTY: MenuBarRateLimits = { windows: [] };

function limitResets(
  expiries: readonly string[] | undefined,
  now: number,
  available?: number | null,
): MenuBarRateLimits["limitResets"] {
  const count = available ?? activeResetExpiries(expiries ?? [], now).length;
  if (!count) return undefined;
  return { count, expiresIn: nextResetCountdown(expiries ?? [], now), tone: resetTone(expiries ?? [], now) };
}

/** "fable" → "Fable": the model's own weekly limit. */
function modelLabel(key: string): string {
  return `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

export function getClaudeMenuBarRateLimits(
  usage: ClaudeUsage | null,
  account?: string,
  now: number = Date.now(),
): MenuBarRateLimits {
  if (!usage) return EMPTY;
  const windows: MenuBarRateWindow[] = [];
  const add = (label: string, window: ClaudeRateWindow | null) => {
    if (window)
      windows.push({
        label,
        percentageRemaining: window.percentageRemaining,
        resetsIn: liveResetsIn(window.resetsAt, window.resetsIn, now),
      });
  };
  add("Session", usage.fiveHour);
  add("Weekly", usage.sevenDay);
  for (const [model, window] of Object.entries(usage.modelWindows ?? {})) add(modelLabel(model), window);
  return {
    account,
    plan: usage.plan || undefined,
    windows,
    limitResets: limitResets(usage.limitResets, now),
  };
}

function codexWindow(label: string, window: CodexRateLimitWindow | undefined, now: number): MenuBarRateWindow[] {
  if (!window) return [];
  const seconds = codexResetsIn(window, now);
  const resetsIn = !Number.isFinite(seconds) ? null : seconds <= 0 ? "now" : formatDuration(seconds);
  return [{ label, percentageRemaining: window.percentageRemaining, resetsIn }];
}

export function getCodexMenuBarRateLimits(
  usage: CodexUsage | null,
  account?: string,
  now: number = Date.now(),
): MenuBarRateLimits {
  if (!usage) return EMPTY;
  return {
    account,
    plan: usage.account || undefined,
    windows: [
      ...codexWindow("Session", usage.fiveHourLimit, now),
      ...codexWindow("Weekly", usage.weeklyLimit, now),
      ...codexWindow("Code Review", usage.codeReviewLimit, now),
    ],
    limitResets: limitResets(usage.resetCredits?.expiresAtList, now, usage.resetCredits?.availableCount),
  };
}

/** "79% · 4h 3m": the percentage in the chosen display mode, then time until the window resets. */
export function formatMenuBarRateWindow(window: MenuBarRateWindow, mode: PercentageDisplayMode): MenuBarRateRow {
  if (!Number.isFinite(window.percentageRemaining)) return { title: window.label, subtitle: "Unavailable" };
  const remaining = Math.min(100, Math.max(0, window.percentageRemaining));
  const value = `${toDisplayPercent(remaining, mode)}%`;
  return {
    title: window.label,
    subtitle: window.resetsIn ? `${value} · ${window.resetsIn}` : value,
    percentageRemaining: remaining,
  };
}

export function getMenuBarRateLimitContent(
  limits: MenuBarRateLimits,
  mode: PercentageDisplayMode,
  isLoading: boolean,
  errorMessage: string | null,
  /** The row shown while loading: "Refreshing…" when there were numbers before. */
  loadingText = "Loading…",
): { title: string; rows: MenuBarRateRow[]; status: "ready" | "loading" | "error" | "empty" } {
  // The card's header: account and plan. Without either, say which way the percentages run.
  const title =
    [limits.account, limits.plan].filter(Boolean).join(" · ") || (mode === "used" ? "Quota used" : "Quota remaining");
  if (isLoading) return { title, rows: [{ title: loadingText }], status: "loading" };
  if (errorMessage) return { title, rows: [{ title: "Usage unavailable" }], status: "error" };
  const rows = limits.windows.map((window) => formatMenuBarRateWindow(window, mode));
  if (limits.limitResets) {
    const { count, expiresIn, tone } = limits.limitResets;
    rows.push({
      title: "Limit resets",
      subtitle: expiresIn ? `${formatResetCount(count)} · ${expiresIn}` : formatResetCount(count),
      tone,
    });
  }
  if (rows.length === 0) return { title, rows: [{ title: "No limits reported" }], status: "empty" };
  return { title, rows, status: "ready" };
}

/**
 * Submenu for any other agent, from the rows of its usage card: quota rows get a pie and
 * "value · reset", Limit resets keep their tone, and plain rows show their value.
 */
export function getCardMenuContent(card: UsageCard): { title?: string; rows: MenuBarRateRow[] } {
  const rows = card.sections.flat().map((row): MenuBarRateRow => {
    const title = displayLabel(row.label);
    const subtitle = [row.value, row.meta].filter(Boolean).join(" · ") || undefined;
    if (row.bar) return { title, subtitle, percentageRemaining: row.bar.remaining };
    return { title, subtitle, ...(row.tone && { tone: row.tone }) };
  });
  const title = [card.account, card.badge].filter(Boolean).join(" · ") || undefined;
  return { title, rows };
}

/** An agent as the menu bar item reads it: its headline text, e.g. "79%" or "Auto 80%  API 60%". */
export interface OverviewAgent<TId extends string = string> {
  providerId: TId;
  active: boolean;
  text: string;
}

/**
 * The agent the menu bar item shows: the chosen provider's first account with usage.
 * Its value is the headline percentage, or the text itself for a balance. Undefined until that agent has usage.
 */
export function getMenuBarAgent<TId extends string>(
  agents: readonly OverviewAgent<TId>[],
  choice: TId,
): { providerId: TId; value: string } | undefined {
  for (const agent of agents) {
    if (!agent.active || agent.providerId !== choice) continue;
    const value = agent.text.match(/\d+(?:\.\d+)?%/)?.[0] ?? agent.text.trim();
    if (value && value !== "—") return { providerId: agent.providerId, value };
  }
  return undefined;
}

/**
 * When the quota behind an agent's headline value resets, e.g. "4h 43m": the quota whose shown percentage matches the
 * value ("94%", remaining or used per the display mode), else the first quota.
 */
export function headlineReset(
  quotas: readonly { remaining: number; reset?: string | null }[],
  value: string,
  mode: PercentageDisplayMode,
): string | undefined {
  const shown = Number(value.match(/(\d+(?:\.\d+)?)%/)?.[1]);
  const valid = quotas.filter((quota) => Number.isFinite(quota.remaining));
  // Prefer the exact quota when two windows round to the same percentage.
  const match =
    valid.find((quota) => toDisplayPercent(quota.remaining, mode) === shown) ??
    valid.find((quota) => Math.round(toDisplayPercent(quota.remaining, mode)) === Math.round(shown)) ??
    valid[0];
  const reset = match?.reset?.trim();
  return reset && reset !== "—" ? reset : undefined;
}
