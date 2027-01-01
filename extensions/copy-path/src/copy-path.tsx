import { closeMainWindow, getFrontmostApplication } from "@raycast/api";
import { finderBundleId, qSpaceBundleId } from "./utils/constants";
import {
  copyFinderPath,
  copyBrowserTabUrl,
  showLoadingHUD,
  isEmpty,
  copyUnSupportedAppContent,
  copyWindowPath,
  copyQSpacePath,
  copySelectedPickerPath,
  startReads,
} from "./utils/common-utils";

export default async () => {
  await closeMainWindow();
  const frontmostApp = await getFrontmostApplication();
  if (frontmostApp.bundleId === finderBundleId) {
    await showLoadingHUD("Copying...");
    // get finder path
    await copyFinderPath();
  } else if (frontmostApp.bundleId === qSpaceBundleId) {
    await showLoadingHUD("Copying...");
    await copyQSpacePath();
  } else {
    // Start reading from the app before waiting for anything else, the loading tip included.
    startReads(frontmostApp);
    await showLoadingHUD("Copying...");
    if (await copySelectedPickerPath(frontmostApp)) return;
    const windowPath = await copyWindowPath(frontmostApp);
    if (!isEmpty(windowPath)) {
      return;
    }

    // An empty string means unsupported. A null result means the copy was aborted.
    const url = await copyBrowserTabUrl(frontmostApp);
    if (url === "") {
      await copyUnSupportedAppContent(frontmostApp);
    }
  }
};
