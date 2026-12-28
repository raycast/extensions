import { Icon, List } from "@raycast/api";

import { formatResetTime } from "../agents/format.ts";
import { formatPercentDisplay, toDisplayPercent, type PercentageDisplayMode } from "../agents/percentage-display.ts";
import type { Accessory } from "../agents/types.ts";
import {
  formatErrorOrNoData,
  generateAsciiBar,
  generatePieIcon,
  getLoadingAccessory,
  getNoDataAccessory,
  getPercentageDisplayMode,
  renderErrorOrNoData,
} from "../agents/ui.tsx";
import type { VercelTokenPassError, VercelTokenPassUsage, VercelTokenPassWindow } from "./types.ts";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const percent = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function formatUsd(value: number): string {
  return usd.format(value);
}

function formatPercent(value: number): string {
  return percent.format(value);
}

/** The list accessory tracks the 5-hour limit when reported, falling back to the monthly allowance. */
function getPrimaryRemainingPercent(usage: VercelTokenPassUsage): number | null {
  const windowPercent = usage.window?.percentageRemaining;
  if (typeof windowPercent === "number" && Number.isFinite(windowPercent)) return windowPercent;
  return usage.percentageRemaining;
}

function isWindowActive(window: VercelTokenPassWindow): boolean {
  return window.startedAt !== null || window.resetsAt !== null;
}

function formatMonthlyAmount(usage: VercelTokenPassUsage): string {
  return usage.granted !== null
    ? `${formatUsd(usage.remaining)} of ${formatUsd(usage.granted)} left`
    : `${formatUsd(usage.remaining)} left`;
}

function formatPercentLine(label: string, percentageRemaining: number, mode: PercentageDisplayMode): string {
  return `${label}: ${generateAsciiBar(toDisplayPercent(percentageRemaining, mode))} ${formatPercentDisplay(percentageRemaining, mode, formatPercent)}`;
}

export function formatVercelTokenPassUsageText(
  usage: VercelTokenPassUsage | null,
  error: VercelTokenPassError | null,
): string {
  const fallback = formatErrorOrNoData("Vercel Token Pass", usage, error);
  if (fallback !== null) return fallback;
  const u = usage as VercelTokenPassUsage;
  const mode = getPercentageDisplayMode();

  const lines = ["Vercel Token Pass Usage"];
  if (u.window) {
    if (u.window.percentageRemaining !== null) {
      lines.push(formatPercentLine("5h Limit", u.window.percentageRemaining, mode));
    } else {
      lines.push("5h Limit");
    }
    lines.push(`Used: ${formatUsd(u.window.used)} of ${formatUsd(u.window.limit)}`);
    if (u.window.resetsAt) {
      lines.push(`Resets In: ${formatResetTime(u.window.resetsAt)}`);
    } else if (!isWindowActive(u.window)) {
      lines.push("Status: Starts on first request");
    }
    lines.push("");
  }

  if (u.percentageRemaining !== null) {
    lines.push(formatPercentLine("Monthly Allowance", u.percentageRemaining, mode));
  } else {
    lines.push(`Monthly Allowance: ${formatUsd(u.remaining)} left`);
  }
  lines.push(`Remaining: ${formatMonthlyAmount(u)}`);
  if (u.granted !== null) {
    lines.push(`Used: ${formatUsd(Math.max(0, u.granted - u.remaining))}`);
  }
  if (u.resetsAt) {
    lines.push(`Resets In: ${formatResetTime(u.resetsAt)}`);
  }

  return lines.join("\n");
}

export function renderVercelTokenPassDetail(
  usage: VercelTokenPassUsage | null,
  error: VercelTokenPassError | null,
): React.ReactNode {
  const fallback = renderErrorOrNoData(usage, error);
  if (fallback !== null) return fallback;
  const u = usage as VercelTokenPassUsage;
  const mode = getPercentageDisplayMode();

  return (
    <List.Item.Detail.Metadata>
      {u.window && (
        <>
          <List.Item.Detail.Metadata.Label
            title="5h Limit"
            text={
              u.window.percentageRemaining !== null
                ? `${generateAsciiBar(toDisplayPercent(u.window.percentageRemaining, mode))} ${formatPercentDisplay(u.window.percentageRemaining, mode, formatPercent)}`
                : `${formatUsd(Math.max(0, u.window.limit - u.window.used))} left`
            }
          />
          <List.Item.Detail.Metadata.Label
            title="Used"
            text={`${formatUsd(u.window.used)} of ${formatUsd(u.window.limit)}`}
          />
          {u.window.resetsAt ? (
            <List.Item.Detail.Metadata.Label title="Resets In" text={formatResetTime(u.window.resetsAt)} />
          ) : !isWindowActive(u.window) ? (
            <List.Item.Detail.Metadata.Label title="Status" text="Starts on first request" />
          ) : null}
          <List.Item.Detail.Metadata.Separator />
        </>
      )}

      <List.Item.Detail.Metadata.Label
        title="Monthly Allowance"
        text={
          u.percentageRemaining !== null
            ? `${generateAsciiBar(toDisplayPercent(u.percentageRemaining, mode))} ${formatPercentDisplay(u.percentageRemaining, mode, formatPercent)}`
            : `${formatUsd(u.remaining)} left`
        }
      />
      <List.Item.Detail.Metadata.Label title="Remaining" text={formatMonthlyAmount(u)} />
      {u.granted !== null && (
        <List.Item.Detail.Metadata.Label title="Used" text={formatUsd(Math.max(0, u.granted - u.remaining))} />
      )}
      {u.resetsAt && <List.Item.Detail.Metadata.Label title="Resets In" text={formatResetTime(u.resetsAt)} />}
    </List.Item.Detail.Metadata>
  );
}

export function getVercelTokenPassAccessory(
  usage: VercelTokenPassUsage | null,
  error: VercelTokenPassError | null,
  isLoading: boolean,
): Accessory {
  if (isLoading) return getLoadingAccessory("Vercel Token Pass");

  if (error) {
    if (error.type === "not_configured") return { text: "Not Configured", tooltip: error.message };
    if (error.type === "no_token_pass") return { text: "No Token Pass", tooltip: error.message };
    if (error.type === "unavailable") return { text: "Unavailable", tooltip: error.message };
    if (error.type === "unauthorized") return { text: "Key Invalid", tooltip: error.message };
    if (error.type === "forbidden") return { text: "Access Denied", tooltip: error.message };
    if (error.type === "network_error") return { text: "Network Error", tooltip: error.message };
    if (error.type === "parse_error") return { text: "Parse Error", tooltip: error.message };
    return { text: "Error", tooltip: error.message };
  }

  if (!usage) return getNoDataAccessory();

  const remainingPercent = getPrimaryRemainingPercent(usage);
  const monthlyText =
    usage.percentageRemaining !== null
      ? `${formatPercentDisplay(usage.percentageRemaining, getPercentageDisplayMode(), formatPercent)} (${formatMonthlyAmount(usage)})`
      : formatMonthlyAmount(usage);
  const windowText = usage.window
    ? usage.window.percentageRemaining !== null
      ? `${formatPercentDisplay(usage.window.percentageRemaining, getPercentageDisplayMode(), formatPercent)} (${formatUsd(Math.max(0, usage.window.limit - usage.window.used))} left)`
      : `${formatUsd(Math.max(0, usage.window.limit - usage.window.used))} left`
    : "Not included";
  const tooltipParts = [
    usage.window ? `5h: ${windowText}` : undefined,
    `Monthly: ${monthlyText}`,
    usage.resetsAt ? `Resets in ${formatResetTime(usage.resetsAt)}` : undefined,
  ].filter(Boolean);

  if (remainingPercent === null) {
    return {
      icon: Icon.Coins,
      text: formatUsd(usage.remaining),
      tooltip: tooltipParts.join(" | "),
    };
  }

  const mode = getPercentageDisplayMode();
  return {
    icon: generatePieIcon(remainingPercent),
    text: `${formatPercent(toDisplayPercent(remainingPercent, mode))}%`,
    tooltip: tooltipParts.join(" | "),
  };
}
