import { environment, getPreferenceValues, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import path from "path";
import { withViewerToken } from "./viewer-token";
import { runViewer } from "swift:../swift/HotkeysViewer";

export default async function Command() {
  try {
    const htmlPath = path.join(environment.assetsPath, "raycast-hotkeys.html");
    await showHUD("Opening Raycast Hotkeys Map");
    const { mcpBearerToken } = getPreferenceValues<{
      mcpBearerToken?: string;
    }>();
    await withViewerToken(mcpBearerToken?.trim() ?? "", (socketPath) =>
      runViewer(htmlPath, socketPath),
    );
  } catch (error) {
    await showFailureToast(error, { title: "Failed to open Hotkeys Map" });
  }
}
