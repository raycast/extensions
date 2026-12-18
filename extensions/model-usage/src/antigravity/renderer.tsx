import { List } from "@raycast/api";
import React from "react";

import { accountIdentity, liveResetsIn } from "../agents/format.ts";
import { formatPercentDisplay, toDisplayPercent, type PercentageDisplayMode } from "../agents/percentage-display.ts";
import type { Accessory } from "../agents/types.ts";
import * as ui from "../agents/ui.tsx";
import { effectiveAntigravityPercent } from "./effective-remaining.ts";
import { getQuotaRows } from "./quota-rows.ts";
import type { AntigravityError, AntigravityModelQuota, AntigravityQuotaGroup, AntigravityUsage } from "./types.ts";

const { Metadata } = List.Item.Detail;
const { Label, Separator } = Metadata;

type Usage = AntigravityUsage | null;
type Failure = AntigravityError | null;

/** Short badge text for each failure; anything else reads "Error". The tooltip carries the full message. */
const ERROR_BADGES: Partial<Record<AntigravityError["type"], string>> = {
  not_running: "Not Running",
  missing_csrf: "Restart Needed",
  port_detection_failed: "Not Reachable",
  api_error: "API Error",
  unauthorized: "Token Expired",
  cli_outdated: "Update Needed",
  rate_limited: "Rate Limited",
  server_error: "Server Error",
  network_error: "Network Error",
};

/** Groups that still have a bucket to show. */
function visibleGroups(usage: AntigravityUsage): AntigravityQuotaGroup[] {
  return (usage.quotaGroups ?? []).filter((group) => group.buckets.length > 0);
}

/** A bar and the percentage, in the user's display mode (remaining or used). */
function meter(percentLeft: number, mode: PercentageDisplayMode, width?: number): string {
  return `${ui.generateAsciiBar(toDisplayPercent(percentLeft, mode), width)} ${formatPercentDisplay(percentLeft, mode)}`;
}

/** One row pair per quota bucket ("Gemini 5h", "Other Weekly"…), in the order getQuotaRows gives. */
function bucketRows(groups: AntigravityQuotaGroup[], mode: PercentageDisplayMode): React.ReactNode {
  return getQuotaRows(groups).map(({ title, bucket }, index) => (
    <React.Fragment key={`${bucket.bucketId}-${bucket.window}-${index}`}>
      <Label title={title} text={meter(bucket.percentLeft, mode, 10)} />
      <Label title="Resets In" text={liveResetsIn(bucket.resetAt, bucket.resetsIn) ?? "unknown"} />
    </React.Fragment>
  ));
}

/** The picked models, for older servers that report per-model quotas. A missing primary says so. */
function modelRows(usage: AntigravityUsage, mode: PercentageDisplayMode): React.ReactNode {
  const slots: [string, AntigravityModelQuota | null][] = [
    ["Primary", usage.primaryModel],
    ["Secondary", usage.secondaryModel],
    ["Tertiary", usage.tertiaryModel],
  ];
  return slots.map(([slot, model], index) => {
    if (!model) return index === 0 ? <Label key={slot} title={slot} text="No quota data" /> : null;
    return (
      <React.Fragment key={slot}>
        {index > 0 && <Separator />}
        <Label title={`${slot} Model`} text={model.label} />
        <Label title={mode === "used" ? "Used" : "Remaining"} text={meter(model.percentLeft, mode)} />
        <Label title="Resets In" text={liveResetsIn(model.resetAt, model.resetsIn) ?? "unknown"} />
      </React.Fragment>
    );
  });
}

export function renderAntigravityDetail(usage: Usage, error: Failure): React.ReactNode {
  const placeholder = ui.renderErrorOrNoData(usage, error);
  if (placeholder !== null || !usage) return placeholder;

  const mode = ui.getPercentageDisplayMode();
  const account = accountIdentity(usage.accountEmail);
  const groups = visibleGroups(usage);
  return (
    <Metadata>
      {account && <Label title="Email" text={account} />}
      {usage.accountPlan && <Label title="Plan" text={usage.accountPlan} />}
      <Separator />
      {groups.length > 0 ? bucketRows(groups, mode) : modelRows(usage, mode)}
    </Metadata>
  );
}

/** Each group's buckets, indented under the group name. */
function groupsTooltip(groups: AntigravityQuotaGroup[], mode: PercentageDisplayMode): string {
  return groups
    .flatMap((group) => [
      group.displayName,
      ...group.buckets.map((bucket) => `  ${bucket.displayName}: ${toDisplayPercent(bucket.percentLeft, mode)}%`),
    ])
    .join("\n");
}

export function getAntigravityAccessory(usage: Usage, error: Failure, isLoading: boolean): Accessory {
  if (isLoading) return ui.getLoadingAccessory("Antigravity");
  if (error) return { text: ERROR_BADGES[error.type] ?? "Error", tooltip: error.message };

  const groups = usage ? visibleGroups(usage) : [];
  const primary = usage?.primaryModel ?? null;
  if (groups.length === 0 && !primary) return ui.getNoDataAccessory();

  const mode = ui.getPercentageDisplayMode();
  let percent: number;
  let tooltip: string;
  if (groups.length > 0) {
    // First-party (Gemini) buckets only: an exhausted Claude/GPT pool shouldn't drag a healthy account
    // to zero. Every bucket still shows in the tooltip and the detail panel.
    percent = effectiveAntigravityPercent(groups);
    tooltip = groupsTooltip(groups, mode);
  } else {
    const shown = [primary, usage?.secondaryModel].filter((model): model is AntigravityModelQuota => !!model);
    percent = shown[0].percentLeft;
    tooltip = shown.map((model) => `${model.label}: ${toDisplayPercent(model.percentLeft, mode)}%`).join("\n");
  }
  return { icon: ui.generatePieIcon(percent), text: `${toDisplayPercent(percent, mode)}%`, tooltip };
}
