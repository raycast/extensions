import { List } from "@raycast/api";
import type { ReactNode } from "react";

import { generateAsciiBar } from "../agents/detail-format.ts";
import { formatResetTime } from "../agents/format.ts";
import { formatPercentDisplay, toDisplayPercent, type PercentageDisplayMode } from "../agents/percentage-display.ts";
import type { Accessory } from "../agents/types.ts";
import * as ui from "../agents/ui.tsx";
import type { OpencodegoError, OpencodegoUsage, OpencodegoWindowUsage } from "./types.ts";

const { Metadata } = List.Item.Detail;

/** The three limits in card order, with the names shown for them on the card and in the tooltip. */
const LIMITS = [
  { key: "rolling", card: "Rolling Limit", short: "Rolling" },
  { key: "weekly", card: "Weekly Limit", short: "Weekly" },
  { key: "monthly", card: "Monthly Limit", short: "Monthly" },
] as const;

const ERROR_BADGES: Partial<Record<OpencodegoError["type"], string>> = {
  not_configured: "Not Configured",
  unauthorized: "Key Invalid",
  forbidden: "No Go Plan",
  network_error: "Network Error",
  server_error: "Server Error",
  rate_limited: "Rate Limited",
};

/** The API reports the share used; the card shows what is left, as a whole percentage. */
function wholePercentLeft(window: OpencodegoWindowUsage): number {
  return Math.round(Math.min(100, Math.max(0, 100 - window.percent)));
}

function limitText(window: OpencodegoWindowUsage, mode: PercentageDisplayMode): string {
  const left = wholePercentLeft(window);
  return `${generateAsciiBar(toDisplayPercent(left, mode))} ${formatPercentDisplay(left, mode)}`;
}

export function renderOpencodegoDetail(usage: OpencodegoUsage | null, error: OpencodegoError | null): ReactNode {
  if (error || !usage) return ui.renderErrorOrNoData(usage, error);
  const mode = ui.getPercentageDisplayMode();
  return (
    <Metadata>
      {LIMITS.flatMap(({ key, card }) => {
        const window = usage[key];
        const meter = <Metadata.Label key={key} title={card} text={limitText(window, mode)} />;
        if (!window.resetsAt) return [meter];
        return [
          meter,
          <Metadata.Label key={`${key}-reset`} title="Resets In" text={formatResetTime(window.resetsAt)} />,
        ];
      })}
    </Metadata>
  );
}

/** The badge shows the rolling window; the tooltip lists all three. */
function limitsBadge(usage: OpencodegoUsage): Accessory {
  const mode = ui.getPercentageDisplayMode();
  const rollingLeft = wholePercentLeft(usage.rolling);
  const lines = LIMITS.map(({ key, short }) => `${short}: ${formatPercentDisplay(wholePercentLeft(usage[key]), mode)}`);
  return {
    icon: ui.generatePieIcon(rollingLeft),
    text: `${toDisplayPercent(rollingLeft, mode)}%`,
    tooltip: lines.join("\n"),
  };
}

export function getOpencodegoAccessory(
  usage: OpencodegoUsage | null,
  error: OpencodegoError | null,
  loading: boolean,
): Accessory {
  if (loading) return ui.getLoadingAccessory("OpenCode Go");
  if (error) return { text: ERROR_BADGES[error.type] ?? "Error", tooltip: error.message };
  return usage ? limitsBadge(usage) : ui.getNoDataAccessory();
}
