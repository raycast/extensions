import { List } from "@raycast/api";
import type { ReactNode } from "react";

import { accountIdentity, liveResetsIn } from "../agents/format.ts";
import { activeResetExpiries, formatResetCount, nextResetCountdown } from "../agents/limit-resets.ts";
import { formatPercentDisplay, toDisplayPercent, type PercentageDisplayMode } from "../agents/percentage-display.ts";
import type { Accessory } from "../agents/types.ts";
import { generateAsciiBar, generatePieIcon, getNoDataAccessory, getResetColor } from "../agents/ui.tsx";
import { getLoadingAccessory, getPercentageDisplayMode, renderErrorOrNoData } from "../agents/ui.tsx";
import type { ClaudeError, ClaudeErrorType, ClaudeExtraUsage, ClaudeRateWindow, ClaudeUsage } from "./types.ts";

type Row = { title: string; text: List.Item.Detail.Metadata.Label.Props["text"] } | "separator";

/** Badge text per error; anything unlisted reads "Error". */
const ERROR_BADGES: Partial<Record<ClaudeErrorType, string>> = {
  not_configured: "Not Configured",
  missing_scope: "Missing Scope",
  unauthorized: "Token Expired",
  server_error: "Server Error",
  network_error: "Network Error",
  rate_limited: "Rate Limited",
};

export function claudeAccount(usage: ClaudeUsage | null): string | undefined {
  const who = usage?.identity;
  return accountIdentity(who?.email, who?.displayName);
}

/** "USD 12.34 / USD 50.00", or only the spend when there's no monthly cap. */
function describeSpend(extra: ClaudeExtraUsage): string {
  const money = (amount: number): string => `${extra.currency} ${amount.toFixed(2)}`;
  return extra.limit === null ? money(extra.used) : `${money(extra.used)} / ${money(extra.limit)}`;
}

type LabelledWindow = { title: string; tooltip: string; window: ClaudeRateWindow };

/** Every window in card order: session, weekly, then each model's weekly limit ("fable" → "Fable"). */
function labelledWindows(usage: ClaudeUsage): LabelledWindow[] {
  const labelled: LabelledWindow[] = [];
  if (usage.fiveHour) labelled.push({ title: "Session", tooltip: "5h Limit", window: usage.fiveHour });
  if (usage.sevenDay) labelled.push({ title: "Weekly", tooltip: "Weekly Limit", window: usage.sevenDay });
  for (const [model, window] of Object.entries(usage.modelWindows ?? {})) {
    const title = model.charAt(0).toUpperCase() + model.slice(1);
    labelled.push({ title, tooltip: title, window });
  }
  return labelled;
}

function windowRows(name: string, window: ClaudeRateWindow, mode: PercentageDisplayMode): Row[] {
  const left = window.percentageRemaining;
  const rows: Row[] = [
    { title: name, text: `${generateAsciiBar(toDisplayPercent(left, mode))} ${formatPercentDisplay(left, mode)}` },
  ];
  const countdown = liveResetsIn(window.resetsAt, window.resetsIn);
  if (countdown) rows.push({ title: "Resets In", text: countdown });
  return rows;
}

function resetRows(expiries: string[]): Row[] {
  const live = activeResetExpiries(expiries);
  if (live.length === 0) return [];
  return [
    { title: "Limit Resets", text: { value: formatResetCount(live.length), color: getResetColor(expiries) } },
    { title: "Limit Resets Expires", text: nextResetCountdown(expiries) ?? "" },
  ];
}

function detailRows(usage: ClaudeUsage, mode: PercentageDisplayMode): Row[] {
  const account = claudeAccount(usage);
  return [
    ...(account ? [{ title: "Account", text: account }] : []),
    { title: "Plan", text: usage.plan },
    "separator",
    ...labelledWindows(usage).flatMap(({ title, window }) => windowRows(title, window, mode)),
    ...(usage.extraUsage ? [{ title: "Extra Usage", text: describeSpend(usage.extraUsage) }] : []),
    ...resetRows(usage.limitResets ?? []),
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

export function renderClaudeDetail(data: ClaudeUsage | null, failure: ClaudeError | null): ReactNode {
  return renderErrorOrNoData(data, failure) ?? drawRows(detailRows(data as ClaudeUsage, getPercentageDisplayMode()));
}

export function getClaudeAccessory(
  data: ClaudeUsage | null,
  failure: ClaudeError | null,
  isLoading: boolean,
): Accessory {
  if (isLoading) return getLoadingAccessory("Claude");
  if (failure) return { text: ERROR_BADGES[failure.type] ?? "Error", tooltip: failure.message };
  if (!data) return getNoDataAccessory();

  const mode = getPercentageDisplayMode();
  const percent = (window: ClaudeRateWindow): string => `${toDisplayPercent(window.percentageRemaining, mode)}%`;
  const account = claudeAccount(data);
  const lines = [
    ...(account ? [account] : []),
    ...labelledWindows(data).map(({ tooltip, window }) => `${tooltip}: ${percent(window)}`),
    ...(data.extraUsage ? [`Extra: ${describeSpend(data.extraUsage)}`] : []),
  ];

  const headline = data.fiveHour ?? data.sevenDay;
  return {
    icon: headline ? generatePieIcon(headline.percentageRemaining) : undefined,
    text: headline ? percent(headline) : "No rate limits reported",
    tooltip: lines.join("\n"),
  };
}
