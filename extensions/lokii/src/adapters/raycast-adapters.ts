import { LocalStorage, Toast, open, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import {
  findLokiiApp,
  launchLokiiVisibly,
  startLokiiInBackground,
} from "../lib/lokii-app";
import { HandoffEnvironment } from "../lib/lokii-handoff";
import { KeyValueStorage } from "../lib/recent-search-store";
import { LokiiGateway } from "../lib/search-session";
import { probeLokiiSocket, queryLokiiSocket } from "../lib/socket-client";

export function createUnixSocketLokiiAdapter(): LokiiGateway {
  return {
    probe: probeLokiiSocket,
    query: queryLokiiSocket,
    findInstalledApp: findLokiiApp,
    startInBackground: startLokiiInBackground,
    launchVisibly: launchLokiiVisibly,
  };
}

export function createRaycastKeyValueStorage(): KeyValueStorage {
  return {
    getItem: (key) => LocalStorage.getItem<string>(key),
    setItem: (key, value) => LocalStorage.setItem(key, value),
    removeItem: (key) => LocalStorage.removeItem(key),
  };
}

export function createRaycastHandoffEnvironment(): HandoffEnvironment {
  return {
    findInstalledApp: findLokiiApp,
    openUrl: (url) => open(url),
    notifyNotInstalled: async (downloadUrl) => {
      await showToast({
        style: Toast.Style.Failure,
        title: "Lokii Is Not Installed",
        message: "Install the Lokii macOS app first to open searches in Lokii.",
        primaryAction: {
          title: "Download Lokii",
          onAction: () => open(downloadUrl),
        },
      });
    },
    notifyOpenFailed: async (error) => {
      await showFailureToast(error, { title: "Failed to Open Lokii" });
    },
  };
}
