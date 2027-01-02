import { getPreferenceValues } from "@raycast/api";
import { homedir } from "node:os";
import { defaultGrokBotDataDir, isGrokBotInstalled, readLocalGrokBots } from "./local-data";
import { presentBots, type Presentation } from "./present-bots";
import { loadManualBots, loadWebhooks } from "./storage";
import { configuredWebhookIds } from "./stored-records";
import type { ExtensionPreferences, WebhookTarget } from "./types";
import { parseWebhookTarget } from "./webhook";

export function readPreferences(): ExtensionPreferences {
  return getPreferenceValues<ExtensionPreferences>();
}

export function primaryWebhookFromPreferences(preferences: ExtensionPreferences): WebhookTarget | null {
  return parseWebhookTarget(preferences.primaryBotWebhookUrl ?? "", preferences.primaryBotWebhookKey ?? "");
}

export async function loadPresentation(preferences = readPreferences()): Promise<Presentation> {
  const folder = preferences.dataFolder?.trim() || defaultGrokBotDataDir(homedir());
  const configured = Boolean(preferences.dataFolder?.trim());
  const [appInstalled, manualBots, webhooks, localRead] = await Promise.all([
    isGrokBotInstalled(),
    loadManualBots(),
    loadWebhooks(),
    readLocalGrokBots(folder),
  ]);
  const local = configured && localRead.status === "missing" ? { status: "unreadable" as const } : localRead;
  return presentBots({
    appInstalled,
    local,
    manualBots,
    webhookIds: configuredWebhookIds(webhooks),
  });
}
