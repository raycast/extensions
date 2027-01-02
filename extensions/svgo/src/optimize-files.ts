import {
  Alert,
  closeMainWindow,
  confirmAlert,
  FileSystemItem,
  getSelectedFinderItems,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { selected_files as getSelectedExplorerFiles } from "rust:../rust";

import optimizeItems, { processFilePath } from "./utils";
import { configHelper } from "./utils-2";

const command = async () => {
  try {
    let items: FileSystemItem[];
    if (process.platform === "win32") {
      const { paths, foreground } = await getSelectedExplorerFiles();
      items = paths.filter((path) => path.toLowerCase().endsWith(".svg")).map((path) => ({ path }));
      if (items.length > 0 && !foreground) {
        const targets = items.map(({ path }) => processFilePath(path));
        const confirmed = await confirmAlert({
          title: "Optimize the Selection in File Explorer?",
          message: `File Explorer isn't in front. Optimizing will create or replace the following files.\n\n${targets.join("\n")}`,
          primaryAction: { title: "Optimize", style: Alert.ActionStyle.Destructive },
        });
        if (!confirmed) return;
      }
    } else {
      items = await getSelectedFinderItems();
    }

    if (items.length === 0) {
      await showToast({ style: Toast.Style.Failure, title: "No SVG files selected" });
      return;
    }

    await showToast({ style: Toast.Style.Animated, title: "Optimizing files..." });
    await optimizeItems(items, configHelper.getEnabledPlugins());
    await closeMainWindow();
    await showHUD("🎉 Success");
  } catch (error) {
    console.error(error);
    await showFailureToast(error, { title: "Something went wrong!" });
  }
};

export default command;
