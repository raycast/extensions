import { List } from "@raycast/api";
import type { ReactNode } from "react";

import { accountIdentity, formatDuration } from "../agents/format.ts";
import { formatResetCount, formatTokenCount, nextResetCountdown } from "../agents/limit-resets.ts";
import { formatPercentDisplay, toDisplayPercent, type PercentageDisplayMode } from "../agents/percentage-display.ts";
import type { Accessory } from "../agents/types.ts";
import { generateAsciiBar, generatePieIcon, getNoDataAccessory, getResetColor } from "../agents/ui.tsx";
import { getLoadingAccessory, getPercentageDisplayMode, renderErrorOrNoData } from "../agents/ui.tsx";
import { effectiveRemainingPercent } from "./effective-remaining.ts";
import { codexResetsIn, type CodexError, type CodexErrorType, type CodexRateLimitWindow } from "./types.ts";
import type { CodexAdditionalRateLimit, CodexUsage } from "./types.ts";

type Row = { title: string; text: List.Item.Detail.Metadata.Label.Props["text"] } | "separator";

/** Badge text per error; anything unlisted reads "Error". */
const ERROR_BADGES: Partial<Record<CodexErrorType, string>> = {
  not_configured: "Not Configured",
  unauthorized: "Token Expired",
  server_error: "Server Error",
  network_error: "Network Error",
  rate_limited: "Rate Limited",
};

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

export function codexAccount(usage: CodexUsage | null): string | undefined {
  return accountIdentity(usage?.email, usage?.displayName);
}

/**
 * A title for one window of a named extra limit: the bare name for a five-hour window, "Weekly" or
 * "Monthly" by length, and the window's length when a limit has several unusual ones.
 */
function extraWindowTitle(name: string, lengthSeconds: number, siblings: number): string {
  if (lengthSeconds === 5 * HOUR) return name;
  if (lengthSeconds === 7 * DAY) return `${name} Weekly`;
  if (lengthSeconds >= 28 * DAY && lengthSeconds <= 31 * DAY) return `${name} Monthly`;
  return siblings === 1 ? name : `${name} — ${formatDuration(lengthSeconds)} window`;
}

function extraLimitWindows(limit: CodexAdditionalRateLimit): [string, CodexRateLimitWindow][] {
  const count = limit.windows.length;
  return limit.windows.map((window) => [extraWindowTitle(limit.name, window.limitWindowSeconds, count), window]);
}

/** Windows in card order: session, weekly, each named extra limit, code review. */
function titledWindows(usage: CodexUsage): [string, CodexRateLimitWindow][] {
  const titled: [string, CodexRateLimitWindow][] = [];
  if (usage.fiveHourLimit) titled.push(["Session", usage.fiveHourLimit]);
  if (usage.weeklyLimit) titled.push(["Weekly", usage.weeklyLimit]);
  titled.push(...(usage.additionalRateLimits ?? []).flatMap(extraLimitWindows));
  if (usage.codeReviewLimit) titled.push(["Code Review", usage.codeReviewLimit]);
  return titled;
}

function windowRows(title: string, window: CodexRateLimitWindow, mode: PercentageDisplayMode): Row[] {
  const left = window.percentageRemaining;
  const seconds = codexResetsIn(window);
  return [
    { title, text: `${generateAsciiBar(toDisplayPercent(left, mode))} ${formatPercentDisplay(left, mode)}` },
    ...(Number.isFinite(seconds) ? [{ title: "Resets In", text: formatDuration(seconds) }] : []),
  ];
}

function creditRows({ credits }: CodexUsage): Row[] {
  if (credits.unlimited) return [{ title: "Credits", text: "Unlimited" }];
  return credits.hasCredits ? [{ title: "Credits", text: credits.balance }] : [];
}

function resetRows({ resetCredits }: CodexUsage): Row[] {
  const count = resetCredits?.availableCount ?? 0;
  if (count <= 0) return [];
  const expiries = resetCredits?.expiresAtList ?? [];
  const rows: Row[] = [
    { title: "Limit Resets", text: { value: formatResetCount(count), color: getResetColor(expiries) } },
  ];
  const soonest = nextResetCountdown(expiries);
  if (soonest) rows.push({ title: "Limit Resets Expires", text: soonest });
  return rows;
}

function historyRows({ tokenHistory }: CodexUsage): Row[] {
  if (!tokenHistory) return [];
  return [
    { title: "Today", text: formatTokenCount(tokenHistory.today) },
    { title: "Yesterday", text: formatTokenCount(tokenHistory.yesterday) },
    { title: "Last 30 Days", text: formatTokenCount(tokenHistory.last30Days) },
  ];
}

function detailRows(usage: CodexUsage, mode: PercentageDisplayMode): Row[] {
  const account = codexAccount(usage);
  return [
    ...(account ? [{ title: "Account", text: account }] : []),
    { title: "Plan", text: usage.account },
    "separator",
    ...titledWindows(usage).flatMap(([title, window]) => windowRows(title, window, mode)),
    ...creditRows(usage),
    ...resetRows(usage),
    ...historyRows(usage),
  ];
}

function drawRows(rows: Row[]): ReactNode {
  return (
    <List.Item.Detail.Metadata>
      {rows.map((row, index) =>
        row === "separator" ? (
          <List.Item.Detail.Metadata.Separator key={index} />
        ) : (
          <List.Item.Detail.Metadata.Label key={index} title={row.title} text={row.text} />
        ),
      )}
    </List.Item.Detail.Metadata>
  );
}

export function renderCodexDetail(data: CodexUsage | null, failure: CodexError | null): ReactNode {
  return renderErrorOrNoData(data, failure) ?? drawRows(detailRows(data as CodexUsage, getPercentageDisplayMode()));
}

/**
 * The badge shows the tightest window rather than just the five-hour one, so an exhausted weekly or
 * code-review limit reads as exhausted. Credits stay in the tooltip and detail only.
 */
export function getCodexAccessory(data: CodexUsage | null, failure: CodexError | null, isLoading: boolean): Accessory {
  if (isLoading) return getLoadingAccessory("Codex");
  if (failure) return { text: ERROR_BADGES[failure.type] ?? "Error", tooltip: failure.message };
  if (!data) return getNoDataAccessory();

  const mode = getPercentageDisplayMode();
  const shown = (percentRemaining: number): string => `${toDisplayPercent(percentRemaining, mode)}%`;
  const summary: [string, number][] = [];
  if (data.fiveHourLimit) summary.push(["5h", data.fiveHourLimit.percentageRemaining]);
  if (data.weeklyLimit) summary.push(["Weekly", data.weeklyLimit.percentageRemaining]);
  if (data.codeReviewLimit) summary.push(["Code Review", data.codeReviewLimit.percentageRemaining]);
  for (const extra of data.additionalRateLimits ?? []) {
    summary.push([extra.name, Math.min(...extra.windows.map((window) => window.percentageRemaining))]);
  }

  const tightest = effectiveRemainingPercent(data);
  return {
    icon: generatePieIcon(tightest),
    text: shown(tightest),
    tooltip: summary.map(([label, left]) => `${label}: ${shown(left)}`).join(" | ") || "Codex",
  };
}
