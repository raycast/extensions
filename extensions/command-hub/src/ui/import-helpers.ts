import { Alert, Icon, confirmAlert } from "@raycast/api";
import type { ParseConfigSuccess } from "../domain/schema";
import { configSummary } from "../domain/schema";
import type { HubConfig } from "../domain/types";

export function formatWarnings(warnings: readonly string[], limit = 3): string {
  if (warnings.length === 0) return "";
  const lines = warnings.slice(0, limit).map((warning) => `• ${warning}`);
  const remaining = warnings.length - limit;
  if (remaining > 0) lines.push(`• ${remaining} more adjustment${remaining === 1 ? "" : "s"}.`);
  return `\n\nAdjustments:\n${lines.join("\n")}`;
}

export async function confirmImport(
  parsed: ParseConfigSuccess,
  current?: HubConfig,
  confirm = confirmAlert,
): Promise<boolean> {
  const currentMessage = current
    ? `This will replace your current configuration (${configSummary(current)}).`
    : "This will replace the current configuration.";
  return confirm({
    icon: Icon.Download,
    title: "Import configuration?",
    message: `${currentMessage}\n\nImported: ${configSummary(parsed.config)}.${formatWarnings(parsed.warnings)}`,
    primaryAction: { title: "Replace Configuration", style: Alert.ActionStyle.Destructive },
    dismissAction: { title: "Cancel" },
  });
}

export async function confirmReset(confirm = confirmAlert): Promise<boolean> {
  return confirm({
    icon: Icon.ArrowClockwise,
    title: "Reset Command Hub?",
    message:
      "All custom sections and items will be replaced with a starter configuration built from the apps, Raycast commands and scripts found on this Mac.",
    primaryAction: { title: "Reset to Defaults", style: Alert.ActionStyle.Destructive },
    dismissAction: { title: "Cancel" },
  });
}

export function importedToastMessage(parsed: ParseConfigSuccess): string {
  const adjustments = parsed.warnings.length;
  return adjustments > 0
    ? `${configSummary(parsed.config)} · ${adjustments} adjustment${adjustments === 1 ? "" : "s"}`
    : configSummary(parsed.config);
}
