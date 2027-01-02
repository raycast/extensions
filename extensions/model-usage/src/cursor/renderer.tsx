import { List } from "@raycast/api";
import type { ReactNode } from "react";

import { generateAsciiBar } from "../agents/detail-format.ts";
import { accountIdentity, formatResetTime } from "../agents/format.ts";
import { formatPercentDisplay, toDisplayPercent, type PercentageDisplayMode } from "../agents/percentage-display.ts";
import type { Accessory } from "../agents/types.ts";
import * as ui from "../agents/ui.tsx";
import { formatCursorAccessory, formatPercent } from "./accessory.ts";
import type { CursorError, CursorRateWindow, CursorUsage } from "./types.ts";

const { Metadata } = List.Item.Detail;

/** A card row: a label with its value, or a divider between groups. */
type Row = { title: string; text: string } | "divider";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });

const ERROR_BADGES: Partial<Record<CursorError["type"], string>> = {
  not_configured: "Not Configured",
  unauthorized: "Session Expired",
  server_error: "Server Error",
  network_error: "Network Error",
  rate_limited: "Rate Limited",
};

function gaugeText(window: CursorRateWindow, mode: PercentageDisplayMode): string {
  const left = window.percentageRemaining;
  return `${generateAsciiBar(toDisplayPercent(left, mode))} ${formatPercentDisplay(left, mode, formatPercent)}`;
}

function spendText(used: number, cap: number | null): string {
  return cap === null ? dollars.format(used) : `${dollars.format(used)} / ${dollars.format(cap)}`;
}

function identityRows(usage: CursorUsage): Row[] {
  const who = accountIdentity(usage.accountEmail, usage.accountName);
  return [
    ...(who ? [{ title: "Account", text: who }] : []),
    ...(usage.membershipType ? [{ title: "Plan", text: usage.membershipType }, "divider" as const] : []),
  ];
}

function meterRows(usage: CursorUsage, mode: PercentageDisplayMode): Row[] {
  const { total, legacyRequests: requests } = usage;
  const meters: Row[] = [
    { title: requests ? "Requests" : "Total", text: gaugeText(total, mode) },
    { title: "Resets In", text: total.resetsAt ? formatResetTime(total.resetsAt) : "unknown" },
  ];
  if (requests) meters.push({ title: "Request Usage", text: `${requests.used} / ${requests.limit} requests` });
  if (usage.auto) meters.push("divider", { title: "Auto", text: gaugeText(usage.auto, mode) });
  if (usage.api) meters.push("divider", { title: "API", text: gaugeText(usage.api, mode) });
  return meters;
}

function spendRows(usage: CursorUsage): Row[] {
  const spend: Row[] = [];
  if (usage.planLimitUsd > 0 || usage.planUsedUsd > 0) {
    spend.push({ title: "Included Usage", text: spendText(usage.planUsedUsd, usage.planLimitUsd) });
  }
  const onDemand = usage.onDemand;
  if (onDemand) {
    spend.push({ title: "On-demand", text: spendText(onDemand.usedUsd, onDemand.limitUsd) });
    if (onDemand.personalUsedUsd !== null) {
      spend.push({ title: "Personal On-demand", text: dollars.format(onDemand.personalUsedUsd) });
    }
  }
  return spend.length > 0 ? ["divider", ...spend] : [];
}

function cardRows(usage: CursorUsage, mode: PercentageDisplayMode): Row[] {
  return [...identityRows(usage), ...meterRows(usage, mode), ...spendRows(usage)];
}

export function renderCursorDetail(usage: CursorUsage | null, error: CursorError | null): ReactNode {
  if (error || !usage) return ui.renderErrorOrNoData(usage, error);
  return (
    <Metadata>
      {cardRows(usage, ui.getPercentageDisplayMode()).map((row, index) =>
        row === "divider" ? (
          <Metadata.Separator key={`divider-${index}`} />
        ) : (
          <Metadata.Label key={`${row.title}-${index}`} title={row.title} text={row.text} />
        ),
      )}
    </Metadata>
  );
}

export function getCursorAccessory(usage: CursorUsage | null, error: CursorError | null, loading: boolean): Accessory {
  if (loading) return ui.getLoadingAccessory("Cursor");
  if (error) return { text: ERROR_BADGES[error.type] ?? "Error", tooltip: error.message };
  if (usage === null) return ui.getNoDataAccessory();
  const badge = formatCursorAccessory(usage, ui.getPercentageDisplayMode());
  return { icon: ui.generatePieIcon(badge.remainingForIcon), text: badge.text, tooltip: badge.tooltip };
}
