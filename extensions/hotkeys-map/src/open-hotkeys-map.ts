import {
  environment,
  getPreferenceValues,
  LaunchProps,
  showHUD,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import path from "path";
import { runViewer } from "swift:../swift/HotkeysViewer";
import { buildViewerHash, type ExtensionPreferences } from "./hotkeys";
import { withViewerToken } from "./viewer-token";

interface LaunchContext {
  selectedKey?: string;
}

export default async function Command(
  props: LaunchProps<{ launchContext?: LaunchContext }>,
) {
  try {
    const htmlPath = path.join(environment.assetsPath, "raycast-hotkeys.html");
    const prefs = getPreferenceValues<Preferences.OpenHotkeysMap>();
    const hash = buildViewerHash(
      prefs as ExtensionPreferences,
      props.launchContext?.selectedKey,
    );
    await showHUD("Opening Raycast Hotkeys Map");
    await withViewerToken(prefs.mcpBearerToken?.trim() ?? "", (socketPath) =>
      runViewer(htmlPath, socketPath, hash),
    );
  } catch (error) {
    await showFailureToast(error, { title: "Failed to open Hotkeys Map" });
  }
}
