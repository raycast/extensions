import { previewText } from "./plain-text";
import type { Bot, LocalBot, ManualBot, Message } from "./types";

export type LocalReadResult = { status: "missing" } | { status: "unreadable" } | { status: "ok"; bots: LocalBot[] };

export type Presentation =
  | { screen: "not-installed" }
  | { screen: "unreadable" }
  | { screen: "add-bot" }
  | { screen: "list"; bots: Bot[]; messagesById: Record<string, Message[]>; notice?: "local-unreadable" };

export function presentBots(input: {
  appInstalled: boolean;
  local: LocalReadResult;
  manualBots: ManualBot[];
  webhookIds: ReadonlySet<string>;
}): Presentation {
  const manual = dedupeManual(input.manualBots);

  if (input.local.status === "ok") {
    const bots = mergeBots(input.local.bots, manual, input.webhookIds);
    if (bots.length === 0) {
      return input.appInstalled ? { screen: "add-bot" } : { screen: "not-installed" };
    }
    return {
      screen: "list",
      bots,
      messagesById: messagesFromLocal(input.local.bots),
    };
  }

  if (manual.length > 0) {
    return {
      screen: "list",
      bots: manual.map((bot) => toManualBot(bot, input.webhookIds)),
      messagesById: {},
      notice: input.local.status === "unreadable" ? "local-unreadable" : undefined,
    };
  }

  if (input.local.status === "unreadable" || input.appInstalled) return { screen: "unreadable" };
  return { screen: "not-installed" };
}

function dedupeManual(bots: ManualBot[]): ManualBot[] {
  const seen = new Set<string>();
  const result: ManualBot[] = [];
  for (const bot of bots) {
    const id = bot.id.trim();
    const name = bot.name.trim();
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    result.push({ id, name });
  }
  return result;
}

function mergeBots(localBots: LocalBot[], manual: ManualBot[], webhookIds: ReadonlySet<string>): Bot[] {
  const localIds = new Set(localBots.map((bot) => bot.id));
  const merged: Bot[] = [
    ...localBots.map((bot) => toLocalBot(bot, webhookIds)),
    ...manual.filter((bot) => !localIds.has(bot.id)).map((bot) => toManualBot(bot, webhookIds)),
  ];
  return merged.sort((a, b) => Number(b.pinned === true) - Number(a.pinned === true) || a.name.localeCompare(b.name));
}

function toLocalBot(bot: LocalBot, webhookIds: ReadonlySet<string>): Bot {
  return {
    id: bot.id,
    name: bot.name,
    lastMessagePreview: bot.lastMessagePreview,
    unreadCount: bot.unreadCount,
    pinned: bot.pinned,
    hasWebhook: webhookIds.has(bot.id),
    source: "local",
  };
}

function toManualBot(bot: ManualBot, webhookIds: ReadonlySet<string>): Bot {
  return {
    id: bot.id,
    name: bot.name,
    hasWebhook: webhookIds.has(bot.id),
    source: "manual",
  };
}

function messagesFromLocal(bots: LocalBot[]): Record<string, Message[]> {
  const messagesById: Record<string, Message[]> = {};
  for (const bot of bots) messagesById[bot.id] = bot.messages;
  return messagesById;
}

const DRAFT_PREVIEW_LIMIT = 72;

/** Section subtitle for Chat with Grok Bot. A drafted message says that Enter sends it. */
export function chatSectionSubtitle(input: { botCount: number; draft: string; notice?: "local-unreadable" }): string {
  const trimmed = input.draft.trim();
  if (!trimmed) {
    if (input.notice === "local-unreadable") return "Local data could not be read. Showing bots you added.";
    const label = input.botCount === 1 ? "bot" : "bots";
    return `${input.botCount} ${label}`;
  }

  const preview = previewText(trimmed, DRAFT_PREVIEW_LIMIT) ?? "this message";
  const send = `Enter sends "${preview}"`;
  if (input.notice === "local-unreadable") return `${send}. Local data could not be read.`;
  return send;
}
