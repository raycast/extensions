import {
  Alert,
  confirmAlert,
  environment,
  getPreferenceValues,
  launchCommand,
  LaunchType,
  open,
  showHUD,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { deeplinkRuntime, drainPendingEvents, type DrainSummary, type HookRuntime } from "../lib/hooks.ts";
import type { ExtensionPreferences, Plan } from "../lib/types.ts";

export function getExtensionPrefs(): ExtensionPreferences {
  return getPreferenceValues<ExtensionPreferences>();
}

export function createRaycastHookRuntime(): HookRuntime {
  return deeplinkRuntime(open);
}

export async function drainLocalEventsSilently(): Promise<DrainSummary | null> {
  try {
    return await drainPendingEvents(environment.supportPath, getExtensionPrefs(), createRaycastHookRuntime());
  } catch {
    return null;
  }
}

export async function refreshMenuBar(): Promise<void> {
  try {
    await launchCommand({
      name: "menu-bar-focus-timer",
      type: LaunchType.Background,
    });
  } catch {
    // Menu bar command may be disabled or not mounted
  }
}

export async function showErrorToast(title: string, message?: string): Promise<void> {
  await showFailureToast(new Error(message ?? title), { title, message });
}

export async function runWithHUD(action: () => Promise<void>) {
  try {
    await action();
  } catch (error) {
    await showHUD(error instanceof Error ? error.message : String(error));
  }
}

export async function runForeground(action: () => Promise<void>, retryable = false) {
  try {
    await action();
  } catch (error) {
    await showFailureToast(error, {
      title: "Focus Action Failed",
      ...(retryable && { primaryAction: { title: "Retry", onAction: () => runForeground(action, true) } }),
    });
  }
}

export async function confirmAllowPlan({ config, effective }: Pick<Plan, "config" | "effective">, title: string) {
  if (config.mode !== "allow") return true;
  const denied = [];
  if (!effective.apps.length) denied.push("all non-exempt apps");
  if (!effective.sites.length) denied.push("all websites");
  if (!denied.length) return true;
  return confirmAlert({
    title: "Allow Mode Has Empty List",
    message: `This will block ${denied.join(" and ")}. Continue?`,
    primaryAction: { title, style: Alert.ActionStyle.Destructive },
  });
}
