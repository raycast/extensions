import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { existsSync } from "fs";
import { homedir } from "os";
import { OPENBOT_APP_PATH, nodeAutomationFs, readAutomationFiles, resolveAutomationDirectory } from "./automation";
import { createOpenBotClient, type OpenBotClient } from "./client";
import type { HistoryStore } from "./history";

export type ExtensionPreferences = {
  automationFolder: string;
  defaultAgent: string;
  waitForReply: boolean;
};

type RawPreferences = {
  automationFolder?: string;
  defaultAgent?: string;
  waitForReply?: boolean;
};

export function readExtensionPreferences(): ExtensionPreferences {
  const values = getPreferenceValues<RawPreferences>();
  return {
    automationFolder: resolveAutomationDirectory(values.automationFolder, homedir()),
    defaultAgent: values.defaultAgent?.trim() ?? "",
    waitForReply: values.waitForReply !== false,
  };
}

export function createProductionClient(automationDir: string): OpenBotClient {
  return createOpenBotClient({
    readCredentials: () =>
      readAutomationFiles({
        automationDir,
        appInstalled: existsSync(OPENBOT_APP_PATH),
        fs: nodeAutomationFs,
      }),
  });
}

export function raycastHistoryStore(): HistoryStore {
  return {
    getItem: async (key) => {
      const value = await LocalStorage.getItem<string>(key);
      return value === undefined ? undefined : String(value);
    },
    setItem: async (key, value) => {
      await LocalStorage.setItem(key, value);
    },
  };
}
