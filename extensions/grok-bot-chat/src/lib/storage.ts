import { LocalStorage } from "@raycast/api";
import { parseStoredManualBots, parseStoredWebhooks } from "./stored-records";
import type { ManualBot, WebhookTarget } from "./types";
import { parseWebhookTarget } from "./webhook";

const WEBHOOKS_KEY = "webhooks";
const MANUAL_BOTS_KEY = "manual-bots";

export async function loadWebhooks(): Promise<Record<string, WebhookTarget>> {
  const raw = await LocalStorage.getItem<string>(WEBHOOKS_KEY);
  return parseStoredWebhooks(raw);
}

export async function saveBotWebhook(botId: string, url: string, key: string): Promise<"saved" | "invalid"> {
  const existing = await loadWebhooks();
  const nextKey = key.trim() ? key : (existing[botId]?.key ?? "");
  const target = parseWebhookTarget(url, nextKey);
  if (!target) return "invalid";
  existing[botId] = target;
  await LocalStorage.setItem(WEBHOOKS_KEY, JSON.stringify(existing));
  return "saved";
}

export async function removeBotWebhook(botId: string): Promise<void> {
  const existing = await loadWebhooks();
  delete existing[botId];
  await LocalStorage.setItem(WEBHOOKS_KEY, JSON.stringify(existing));
}

export async function loadManualBots(): Promise<ManualBot[]> {
  const raw = await LocalStorage.getItem<string>(MANUAL_BOTS_KEY);
  return parseStoredManualBots(raw);
}

export async function saveManualBot(bot: ManualBot): Promise<void> {
  const existing = await loadManualBots();
  const without = existing.filter((item) => item.id !== bot.id);
  without.push(bot);
  await LocalStorage.setItem(MANUAL_BOTS_KEY, JSON.stringify(without));
}

export async function removeManualBot(botId: string): Promise<void> {
  const existing = await loadManualBots();
  await LocalStorage.setItem(MANUAL_BOTS_KEY, JSON.stringify(existing.filter((item) => item.id !== botId)));
}
