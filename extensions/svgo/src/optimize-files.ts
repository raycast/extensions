import { closeMainWindow, getSelectedFinderItems, showHUD, showToast, Toast } from "@raycast/api";
import { selected_files as getSelectedExplorerFiles } from "rust:../rust";

import optimizeItems from "./utils";
import { configHelper } from "./utils-2";

const command = async () => {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Optimizing files...",
  });

  try {
    const plugins = configHelper.getEnabledPlugins();
    const items =
      process.platform === "win32"
        ? (await getSelectedExplorerFiles())
            .filter((path) => path.toLowerCase().endsWith(".svg"))
            .map((path) => ({ path }))
        : await getSelectedFinderItems();

    if (items.length === 0) {
      toast.style = Toast.Style.Failure;
      toast.title = "No SVG files selected";
      return;
    }

    await optimizeItems(items, plugins);
    await closeMainWindow();
    showHUD("🎉 Success");
  } catch (error) {
    console.error(error);

    toast.style = Toast.Style.Failure;
    toast.title = "Something went wrong!";
    toast.message = String(error);
  }
};

export default command;
