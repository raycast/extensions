import {
  Application,
  getApplications,
  getPreferenceValues,
  getSelectedFinderItems,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import { explorer_paths as getExplorerPaths } from "rust:../rust";
import { getSelectedFinderWindow, isMac } from "./utils";

export default async () => {
  const preferences = getPreferenceValues<ExtensionPreferences>();
  const applications = await getApplications();
  let vscodeApplication: Application | undefined;

  const appNameMap = {
    "com.microsoft.VSCode": "Visual Studio Code",
    "com.microsoft.VSCodeInsiders": "Visual Studio Code - Insiders",
    "com.vscodium": "VSCodium",
    "com.todesktop.230313mzl4w4u92": "Cursor",
  };

  const appName = appNameMap[preferences.VSCodeVariant];

  if (isMac) {
    vscodeApplication = applications.find((app) => app.bundleId === preferences.VSCodeVariant);
  } else {
    if (appName) {
      vscodeApplication = applications.find((app) => app.name.includes(appName));
    }
  }

  if (!vscodeApplication) {
    await showToast({
      style: Toast.Style.Failure,
      title: `${appName || "Code Editor"} is not installed`,
      primaryAction: {
        title: "Install Visual Studio Code",
        onAction: () => open("https://code.visualstudio.com/download"),
      },
      secondaryAction: {
        title: "Install VSCodium",
        onAction: () => open("https://github.com/VSCodium/vscodium/releases"),
      },
    });
    return;
  }

  try {
    const paths = isMac ? (await getSelectedFinderItems()).map(({ path }) => path) : await getExplorerPaths();
    if (isMac && paths.length === 0) {
      const folder = await getSelectedFinderWindow();
      if (folder) paths.push(folder);
    }

    if (paths.length === 0) throw new Error();
    for (const path of paths) {
      await open(path, vscodeApplication);
    }
  } catch {
    const fileManagerName = isMac ? "Finder" : "File Explorer";
    await showToast({
      style: Toast.Style.Failure,
      title: `No ${fileManagerName} items or window selected`,
    });
  }
};
