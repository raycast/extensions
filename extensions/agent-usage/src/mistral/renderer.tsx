import { List } from "@raycast/api";
import { Fragment } from "react";

import { formatResetTime } from "../agents/format.ts";
import { formatPercentDisplay, toDisplayPercent } from "../agents/percentage-display.ts";
import type { PercentageDisplayMode } from "../agents/percentage-display.ts";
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
import type { MistralAllowance, MistralError, MistralUsage } from "./types.ts";

const percent = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

function formatAllowance(
  { name, percentageRemaining, resetAt }: MistralAllowance,
  mode: PercentageDisplayMode,
): string {
  const usage = `${name}: ${formatPercentDisplay(percentageRemaining, mode, percent.format)}`;
  return resetAt ? `${usage} · Resets in ${formatResetTime(resetAt)}` : usage;
}

export function formatMistralUsageText(usage: MistralUsage | null, error: MistralError | null): string {
  if (error || !usage?.length) return formatErrorOrNoData("Mistral", null, error) ?? "";
  const mode = getPercentageDisplayMode();
  return ["Mistral Usage", ...usage.map((allowance) => formatAllowance(allowance, mode))].join("\n");
}

export function renderMistralDetail(usage: MistralUsage | null, error: MistralError | null): React.ReactNode {
  if (error || !usage?.length) return renderErrorOrNoData(null, error);
  const mode = getPercentageDisplayMode();
  const orderedUsage = [...usage].sort((a, b) => Number(b.name === "API") - Number(a.name === "API"));
  return (
    <List.Item.Detail.Metadata>
      {orderedUsage.map(({ name, percentageRemaining, resetAt }) => (
        <Fragment key={name}>
          <List.Item.Detail.Metadata.Label
            title={name}
            text={`${generateAsciiBar(toDisplayPercent(percentageRemaining, mode))} ${formatPercentDisplay(percentageRemaining, mode, percent.format)}`}
          />
          {resetAt && <List.Item.Detail.Metadata.Label title="Resets In" text={formatResetTime(resetAt)} />}
        </Fragment>
      ))}
    </List.Item.Detail.Metadata>
  );
}

export function getMistralAccessory(
  usage: MistralUsage | null,
  error: MistralError | null,
  isLoading: boolean,
): Accessory {
  if (isLoading) return getLoadingAccessory("Mistral");
  if (error) return { text: error.type === "not_configured" ? "Not Configured" : "Error", tooltip: error.message };
  if (!usage?.length) return getNoDataAccessory();

  // Prefer the API quota: Vibe plan usage through Raycast/CLI drains the API budget, not the Studio one.
  const allowance = usage.find(({ name }) => name === "API") ?? usage[0];
  const mode = getPercentageDisplayMode();
  return {
    icon: generatePieIcon(allowance.percentageRemaining),
    text: `${percent.format(toDisplayPercent(allowance.percentageRemaining, mode))}%`,
    tooltip: usage.map((item) => formatAllowance(item, mode)).join("\n"),
  };
}
