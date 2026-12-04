import { getPreferenceValues, open, openExtensionPreferences, showInFinder, showToast, Toast } from "@raycast/api";
import { ConfigError, resolveBackend } from "./backend";
import { runBatch, summarize } from "./batch";
import { resolveOutputFolder } from "./output";
import { FILE_MANAGER } from "./platform";
import type { ToolRequest } from "./tools";

/** Runs the requests with a progress toast, then shows what was saved and what failed. Returns true when all succeeded. */
export async function runRequests(title: string, requests: ToolRequest[]): Promise<boolean> {
  const cancellation = new AbortController();
  const toast = await showToast({
    style: Toast.Style.Animated,
    title,
    primaryAction: {
      title: "Cancel",
      shortcut: { macOS: { modifiers: ["cmd"], key: "." }, Windows: { modifiers: ["ctrl"], key: "." } },
      onAction: () => cancellation.abort(),
    },
  });

  try {
    const preferences = getPreferenceValues<Preferences>();
    const backend = resolveBackend(preferences);
    const outcome = await runBatch(backend, requests, {
      outputFolder: resolveOutputFolder(preferences),
      signal: cancellation.signal,
      onProgress: (message) => {
        toast.message = message;
      },
    });
    const summary = summarize(outcome);
    toast.style = summary.success ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = summary.title;
    toast.message = summary.message;
    setActions(toast, outcome.results.at(-1)?.path, summary.needsPreferences);
    return summary.success;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Failed";
    toast.message = error instanceof Error ? error.message : String(error);
    setActions(toast, undefined, error instanceof ConfigError);
    return false;
  }
}

function setActions(toast: Toast, resultPath: string | undefined, needsPreferences: boolean) {
  const actions: Toast.ActionOptions[] = [];
  if (needsPreferences) {
    actions.push({ title: "Open Extension Preferences", onAction: () => openExtensionPreferences() });
  }
  if (resultPath) {
    actions.push({ title: `Show in ${FILE_MANAGER}`, onAction: () => showInFinder(resultPath) });
    actions.push({ title: "Open", onAction: () => open(resultPath) });
  }
  [toast.primaryAction, toast.secondaryAction] = actions;
}
