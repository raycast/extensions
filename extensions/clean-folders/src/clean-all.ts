import { Alert, LaunchProps, confirmAlert, showHUD } from "@raycast/api";
import { join } from "node:path";
import { getConfiguredFolders, getLaunchFolders, inspectFolder } from "./folders";
import { moveToTrash } from "./trash";

type LaunchContext = {
  folders?: string[];
};

function getFailureMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unable to move items to Trash";
}

function formatItemCount(count: number): string {
  return `${count} ${count === 1 ? "item" : "items"}`;
}

export default async function Command(props: LaunchProps<{ launchContext: LaunchContext }>) {
  try {
    const paths = props.launchContext?.folders ? getLaunchFolders(props.launchContext.folders) : getConfiguredFolders();

    if (paths.length === 0) {
      await showHUD("No folders configured");
      return;
    }

    const inspections = await Promise.all(paths.map(inspectFolder));
    const folders = inspections.filter((folder) => folder.status === "found");
    const errored = inspections.filter((folder) => folder.status === "error");

    if (folders.length === 0) {
      if (errored.length > 0) {
        await showHUD(`${errored[0].label}: ${errored[0].message}`);
        return;
      }

      await showHUD("Configured folders not found");
      return;
    }

    const itemPaths = folders.flatMap((folder) => folder.entries.map((entry) => join(folder.path, entry)));

    if (itemPaths.length === 0) {
      if (errored.length > 0) {
        await showHUD(`${errored[0].label}: ${errored[0].message}`);
        return;
      }

      await showHUD("✨ Nothing to clean");
      return;
    }

    const summaryLines = [
      ...folders.map((folder) => `${folder.label}: ${folder.entries.length}`),
      ...errored.map((folder) => `${folder.label}: unreadable (${folder.message})`),
    ];

    const confirmed = await confirmAlert({
      title: `Move ${formatItemCount(itemPaths.length)} to Trash?`,
      message: summaryLines.join("\n"),
      primaryAction: {
        title: "Move to Trash",
        style: Alert.ActionStyle.Destructive,
      },
    });

    if (!confirmed) {
      return;
    }

    await moveToTrash(itemPaths);

    await showHUD(`🗑️ Moved ${formatItemCount(itemPaths.length)} to Trash`);
  } catch (error) {
    await showHUD(getFailureMessage(error));
  }
}
