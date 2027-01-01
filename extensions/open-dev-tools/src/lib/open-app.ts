import {
  Clipboard,
  closeMainWindow,
  getApplications,
  open,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { DOWNLOAD_URL, HOMEBREW_INSTALL_CMD } from "./odt";

const APP_BUNDLE_ID = "dev.opendevtools.app";
const APP_NAME = "Open Dev Tools";

export async function openAppTool(
  tool: string,
  useClipboard = true,
  mode?: string,
  noView = false,
): Promise<void> {
  let apps;
  try {
    apps = await getApplications();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (noView) {
      await showHUD(`Could not check installed apps: ${msg}`);
      return;
    }
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not check installed apps",
      message: msg,
    });
    return;
  }
  const app = apps.find(
    (a) => a.bundleId === APP_BUNDLE_ID || a.name === APP_NAME,
  );

  if (!app) {
    if (noView) {
      await showHUD(
        "Open Dev Tools is not installed. Install via Homebrew: brew install --cask open-dev-tools",
      );
      return;
    }
    await showToast({
      style: Toast.Style.Failure,
      title: "Open Dev Tools is not installed",
      message: "Install Open Dev Tools via Homebrew or GitHub Releases.",
      primaryAction: {
        title: "Download App",
        onAction: async (toast) => {
          await open(DOWNLOAD_URL);
          await toast.hide();
        },
      },
      secondaryAction: {
        title: "Copy Homebrew Install Command",
        onAction: async (toast) => {
          await Clipboard.copy(HOMEBREW_INSTALL_CMD);
          await toast.hide();
          await showToast({
            style: Toast.Style.Success,
            title: "Copied Homebrew install command",
          });
        },
      },
    });
    return;
  }

  const params: string[] = [];
  if (useClipboard) {
    params.push("clipboard");
  }
  if (mode) {
    params.push(`mode=${encodeURIComponent(mode)}`);
  }
  const query = params.length > 0 ? `?${params.join("&")}` : "";
  const url = `opendevtools://${encodeURIComponent(tool)}${query}`;

  try {
    await open(url, app);
    await closeMainWindow();
  } catch (err) {
    if (noView) {
      await showHUD(
        "Could not open Open Dev Tools. Launch it once from Applications.",
      );
      return;
    }
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Open Dev Tools",
      message:
        err instanceof Error
          ? `${err.message}. Try launching Open Dev Tools once from Applications.`
          : "Try launching Open Dev Tools once from Applications.",
      primaryAction: {
        title: "Open Applications Folder",
        onAction: async (toast) => {
          await open("/Applications");
          await toast.hide();
        },
      },
    });
  }
}
