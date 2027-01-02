import { List } from "@raycast/api";
import type { ReactNode } from "react";

import { icons } from "../agents/icons.ts";
import { formatResetTime } from "../agents/format.ts";
import type { Accessory } from "../agents/types.ts";
import * as ui from "../agents/ui.tsx";
import { getOpenRouterLimitResetTime } from "./fetcher.ts";
import type { OpenRouterError, OpenRouterUsage } from "./types.ts";

const { Metadata } = List.Item.Detail;

type Row = { title: string; text: string } | "divider";

const ERROR_BADGES: Partial<Record<OpenRouterError["type"], string>> = {
  not_configured: "Not Configured",
  unauthorized: "Key Invalid",
  network_error: "Network Error",
  server_error: "Server Error",
  rate_limited: "Rate Limited",
  parse_error: "Unavailable",
};

/** Credits are US dollars, always shown to the cent. */
const credits = (value: number): string => `$${value.toFixed(2)}`;
const orNoLimit = (value: number | null): string => (value === null ? "No limit" : credits(value));

/** Whose numbers these are: the account's credits, or one API key's spending limit. */
function scopeOf(usage: OpenRouterUsage): string {
  if (usage.source === "account") return "Account credits";
  return usage.label ? `API key ${usage.label}` : "API key";
}

function cardRows(usage: OpenRouterUsage): Row[] {
  const rows: Row[] = [];
  if (usage.label) rows.push({ title: "Account", text: usage.label });
  if (usage.isFreeTier !== undefined) rows.push({ title: "Plan", text: usage.isFreeTier ? "Free" : "Paid" });
  rows.push("divider");
  if (usage.remaining !== null) rows.push({ title: "Credits Remaining", text: credits(usage.remaining) });
  const capTitle = usage.source === "account" ? "Purchased Credits" : "Key Limit";
  rows.push({ title: capTitle, text: orNoLimit(usage.totalCredits) });
  if (usage.limitReset && usage.totalCredits !== null) {
    const nextReset = getOpenRouterLimitResetTime(usage.limitReset);
    rows.push({ title: "Key Limit Resets In", text: formatResetTime(nextReset) });
  }
  rows.push({ title: "Credits Used", text: credits(usage.totalUsage) });
  if (usage.spend) {
    const { daily, weekly, monthly } = usage.spend;
    rows.push(
      { title: "Spent Today", text: credits(daily) },
      { title: "Spent This Week", text: credits(weekly) },
      { title: "Spent This Month", text: credits(monthly) },
    );
  }
  return rows;
}

export function renderOpenRouterDetail(usage: OpenRouterUsage | null, error: OpenRouterError | null): ReactNode {
  if (error || !usage) return ui.renderErrorOrNoData(usage, error);
  return (
    <Metadata>
      {cardRows(usage).map((row, index) =>
        row === "divider" ? (
          <Metadata.Separator key={`divider-${index}`} />
        ) : (
          <Metadata.Label key={row.title} title={row.title} text={row.text} />
        ),
      )}
    </Metadata>
  );
}

/** The balance left when there is a cap, else what has been spent. */
function balanceBadge(usage: OpenRouterUsage): Accessory {
  const spent = `${credits(usage.totalUsage)} used`;
  if (usage.remaining === null) {
    return {
      icon: icons.balance,
      text: spent,
      tooltip: `${scopeOf(usage)}\n${usage.totalCredits === null ? "No spending limit" : "Remaining unavailable"} · ${spent}`,
    };
  }
  const left = credits(usage.remaining);
  const ofCap = usage.totalCredits === null ? "" : ` of ${credits(usage.totalCredits)}`;
  return { icon: icons.balance, text: left, tooltip: `${scopeOf(usage)}\n${left} left${ofCap} · ${spent}` };
}

export function getOpenRouterAccessory(
  usage: OpenRouterUsage | null,
  error: OpenRouterError | null,
  loading: boolean,
): Accessory {
  if (loading) return ui.getLoadingAccessory("OpenRouter");
  if (error) return { text: ERROR_BADGES[error.type] ?? "Error", tooltip: error.message };
  return usage ? balanceBadge(usage) : ui.getNoDataAccessory();
}
