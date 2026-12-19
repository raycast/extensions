import { Color, environment, getPreferenceValues, Image, List } from "@raycast/api";

import { resetTone, type ResetTone } from "./limit-resets.ts";
import type { PercentageDisplayMode } from "./percentage-display.ts";
import { progressRingDataUri } from "./progress-ring.ts";
import { providerIcon, type ProviderIcon } from "./provider-icon.ts";
import type { Accessory, AgentId } from "./types.ts";
import { quotaColor } from "./usage-card.ts";
export { generateAsciiBar } from "./detail-format.ts";

const { Metadata } = List.Item.Detail;

interface ShownError {
  type: string;
  message: string;
}

/** The provider's logo for the current appearance: in colour when in use, a grey glyph otherwise. */
export function getAgentIcon(id: AgentId, active: boolean): ProviderIcon {
  return providerIcon(id, active, environment.appearance);
}

/** The user's global "Percentage Display" preference (remaining by default). */
export function getPercentageDisplayMode(): PercentageDisplayMode {
  const { percentageDisplayMode } = getPreferenceValues<Preferences>();
  return percentageDisplayMode;
}

/**
 * Ring icon for a quota, given the share REMAINING. Its colour always follows what remains, so a
 * nearly spent quota warns in either mode; how much of the ring is filled follows the
 * "Percentage Display" preference (remaining drains down, used fills up).
 */
export function generatePieIcon(remainingPercent: number): Image.ImageLike {
  const remaining = Math.min(100, Math.max(0, remainingPercent));
  const shown = getPercentageDisplayMode() === "used" ? 100 - remaining : remaining;
  const { appearance } = environment;
  return progressRingDataUri(
    shown / 100,
    quotaColor(remaining, appearance),
    appearance === "light" ? "black" : "white",
  );
}

export function renderErrorDetail(failure: ShownError): React.ReactNode {
  return (
    <Metadata>
      <Metadata.Label title="Status" text="Error" />
      <Metadata.Separator />
      <Metadata.Label title="Error Type" text={failure.type} />
    </Metadata>
  );
}

export function renderNoDataDetail(): React.ReactNode {
  return (
    <Metadata>
      <Metadata.Label title="Status" text="No usage yet" />
    </Metadata>
  );
}

export function getLoadingAccessory(agentName: string): Accessory {
  return { text: "Loading…", tooltip: `Fetching ${agentName} usage` };
}

export function getNoDataAccessory(): Accessory {
  return { text: "—", tooltip: "No usage yet" };
}

/** The error or "no usage yet" detail when there is nothing to draw, or null when there is usage. */
export function renderErrorOrNoData(usage: unknown, failure: ShownError | null): React.ReactNode | null {
  if (failure) return renderErrorDetail(failure);
  return usage ? null : renderNoDataDetail();
}

const RESET_TONE_COLORS: Record<ResetTone, Color> = { critical: Color.Red, warning: Color.Orange };

/** Colour for a "Limit Resets" count: red when one expires within 48 hours, orange within a week. */
export function getResetColor(expiries: readonly string[]): Color | undefined {
  const tone = resetTone(expiries);
  return tone ? RESET_TONE_COLORS[tone] : undefined;
}
