import { homedir } from "os";
import { join } from "path";

import { BROWSERS_BUNDLE_ID } from "./useAvailableBrowsers";
import useOrionBookmarks from "./useOrionBookmarks";

export default function useOrionRcBookmarks(enabled: boolean) {
  return useOrionBookmarks(enabled, {
    basePath: join(homedir(), "Library", "Application Support", "Orion RC"),
    browserBundleId: BROWSERS_BUNDLE_ID.orionRc,
    profileStateKey: "orion-rc-profile",
  });
}
