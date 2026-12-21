import {
  Alert,
  confirmAlert,
  environment,
  getPreferenceValues,
  launchCommand,
  LaunchType,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import { crossLaunchCommand } from "raycast-cross-extension";
import { drainPendingEvents, type DrainSummary, type HookRuntime } from "../lib/hooks.ts";
import type { ExtensionPreferences, Plan } from "../lib/types.ts";

export function getExtensionPrefs(): ExtensionPreferences {
  return getPreferenceValues<ExtensionPreferences>();
}

export function createRaycastHookRuntime(): HookRuntime {
  return {
    async launchExtension({ ownerOrAuthorName, extensionName, name, event }) {
      await crossLaunchCommand(
        {
          ownerOrAuthorName,
          extensionName,
          name,
          type: LaunchType.UserInitiated,
          context: { event },
        },
        false,
      );
    },
    async openDeeplink(url) {
      await open(url);
    },
  };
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
  await showToast({
    style: Toast.Style.Failure,
    title,
    message,
  });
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
