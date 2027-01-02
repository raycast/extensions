import { List } from "@raycast/api";
import React from "react";

import { formatResetTime } from "./format.ts";
import { formatPercentDisplay, toDisplayPercent } from "./percentage-display.ts";
import type { Accessory } from "./types.ts";
import type { QuotaSummary, QuotaError, QuotaWindow } from "./quota-data.ts";
import {
  generateAsciiBar,
  generatePieIcon,
  getPercentageDisplayMode,
  getLoadingAccessory,
  getNoDataAccessory,
  renderErrorOrNoData,
} from "./ui.tsx";
export type { QuotaSummary, QuotaWindow } from "./quota-data.ts";

function formatReset(resetsAt: string | null | undefined): string | null {
  if (!resetsAt) return null;
  const formatted = formatResetTime(resetsAt);
  return formatted === "unknown" ? null : formatted;
}

/** Detail rows for providers whose usage is a few percentage windows. */
export function renderQuotaDetail(summary: QuotaSummary): React.ReactNode {
  const mode = getPercentageDisplayMode();
  return (
    <List.Item.Detail.Metadata>
      {summary.account ? <List.Item.Detail.Metadata.Label title="Account" text={summary.account} /> : null}
      {summary.plan ? <List.Item.Detail.Metadata.Label title="Plan" text={summary.plan} /> : null}
      <List.Item.Detail.Metadata.Separator />
      {summary.windows.map((window) => {
        const reset = formatReset(window.resetsAt);
        return (
          <React.Fragment key={window.label}>
            <List.Item.Detail.Metadata.Label
              title={window.label}
              text={
                window.remaining === null
                  ? (window.note ?? "Not reported")
                  : `${generateAsciiBar(toDisplayPercent(window.remaining, mode))} ${formatPercentDisplay(Math.round(window.remaining), mode)}`
              }
            />
            {window.remaining !== null && reset ? (
              <List.Item.Detail.Metadata.Label title="Resets In" text={reset} />
            ) : null}
          </React.Fragment>
        );
      })}
      {summary.extras?.map((extra) => (
        <List.Item.Detail.Metadata.Label key={extra.label} title={extra.label} text={extra.value} />
      ))}
    </List.Item.Detail.Metadata>
  );
}

/** Accessory showing the tightest reported window. */
export function getQuotaAccessory(summary: QuotaSummary): Accessory {
  const mode = getPercentageDisplayMode();
  const reported = summary.windows.filter((window): window is QuotaWindow & { remaining: number } =>
    Number.isFinite(window.remaining),
  );
  const tooltip = [
    summary.account,
    ...(summary.extras ?? []).map((row) => `${row.label}: ${row.value}`),
    ...summary.windows.map((window) =>
      window.remaining === null
        ? `${window.label}: ${window.note ?? "Not reported"}`
        : `${window.label}: ${Math.round(toDisplayPercent(window.remaining, mode))}% ${mode}`,
    ),
  ]
    .filter(Boolean)
    .join("\n");

  if (reported.length === 0) return { text: summary.fallback ?? summary.windows[0]?.note ?? "—", tooltip };
  const tightest = reported.reduce((low, window) => (window.remaining < low.remaining ? window : low));
  return {
    icon: generatePieIcon(tightest.remaining),
    text: `${Math.round(toDisplayPercent(tightest.remaining, mode))}%`,
    tooltip,
  };
}

function quotaRenderer(name: string) {
  return {
    renderDetail(usage: QuotaSummary | null, error: QuotaError | null): React.ReactNode {
      return usage && !error ? renderQuotaDetail(usage) : renderErrorOrNoData(usage, error);
    },
    getAccessory(usage: QuotaSummary | null, error: QuotaError | null, isLoading: boolean): Accessory {
      if (isLoading) return getLoadingAccessory(name);
      if (error) {
        const labels = {
          not_configured: "Not Configured",
          unauthorized: "Check Access",
          network_error: "Network Error",
          server_error: "Server Error",
          rate_limited: "Rate Limited",
          parse_error: "Unavailable",
          unknown: "Error",
        };
        return { text: labels[error.type], tooltip: error.message };
      }
      return usage ? getQuotaAccessory(usage) : getNoDataAccessory();
    },
  };
}

export const ollamaRenderer = quotaRenderer("Ollama");
export const copilotRenderer = quotaRenderer("GitHub Copilot");
