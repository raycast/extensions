import { closeMainWindow, getSelectedFinderItems, showHUD, showToast, Toast } from "@raycast/api";

import optimizeItems from "./utils";
import { configHelper } from "./utils-2";

const command = async () => {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Optimizing files...",
  });

  try {
    const plugins = configHelper.getEnabledPlugins();
    const selectedItems = await getSelectedFinderItems();
    // On Windows this also returns what is selected in other File Explorer windows, so anything that isn't an SVG is skipped.
    const items =
      process.platform === "win32"
        ? selectedItems.filter(({ path }) => path.toLowerCase().endsWith(".svg"))
        : selectedItems;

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
