import { getPreferenceValues, LaunchProps, openExtensionPreferences, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { requestCraftApi } from "./lib/aiTools";

export default async function AddTask({ arguments: args }: LaunchProps<{ arguments: Arguments.AddTask }>) {
  const title = args?.title?.trim();
  if (!title) {
    await showToast({ style: Toast.Style.Failure, title: "Enter a Task Title" });
    return;
  }

  const preferences = getPreferenceValues<Preferences>();
  if (!preferences.apiUrl) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Connect the Craft API First",
      message: "Add a Craft API connection with access to Tasks in extension preferences.",
      primaryAction: { title: "Open Extension Preferences", onAction: openExtensionPreferences },
    });
    return;
  }

  try {
    const response = await requestCraftApi(
      {
        method: "POST",
        path: "/tasks",
        body: JSON.stringify({ tasks: [{ title, location: { type: "inbox" } }] }),
        signal: AbortSignal.timeout(15_000),
      },
      preferences,
    );
    const result = JSON.parse(response) as { items?: { id?: string }[] } | null;
    const item = Array.isArray(result?.items) && result.items.length === 1 ? result.items[0] : undefined;
    if (typeof item?.id !== "string" || !item.id.trim()) {
      throw new Error("Craft did not confirm that the task was created.");
    }
  } catch {
    await showFailureToast(new Error("Check your connection’s task access and look in the Inbox before retrying."), {
      title: "Could Not Confirm the Craft Task",
    });
    return;
  }

  await showHUD("Task added to Craft Inbox");
}
