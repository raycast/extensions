import { homedir } from "node:os";
import path from "node:path";
import type { BrowserId } from "../types";

const support = path.join(homedir(), "Library/Application Support");
export const browserIds = ["chrome", "egolite"] as const;

const browsers = {
  chrome: {
    name: "Google Chrome",
    bundleId: "com.google.Chrome",
    root: path.join(support, "Google/Chrome"),
  },
  egolite: {
    name: "ego lite",
    bundleId: "com.citrolabs.ego.lite",
    root: path.join(support, "Citro Labs/ego lite"),
  },
};

export function browserDefinition(id: BrowserId) {
  return browsers[id];
}

export const browserSettingsKey = "browser-selection-v1";
