import assert from "node:assert/strict";
import { test } from "node:test";
import { extractBotId, validateManualBot } from "../src/lib/bot-id";
import { planChatMessage, planChatSend } from "../src/lib/chat-plan";
import { COPY, PROMPT_CHARACTER_LIMIT } from "../src/lib/constants";
import { chatSectionSubtitle, presentBots, type LocalReadResult } from "../src/lib/present-bots";
import { planQuickMessage } from "../src/lib/quick-plan";
import type { WebhookTarget } from "../src/lib/types";

const webhook: WebhookTarget = { url: "https://example.com/hook", key: "test-key" };

test("quick message always sends to the primary bot", () => {
  const sent = planQuickMessage({
    message: "  Ship the notes  ",
    primaryWebhook: webhook,
  });
  assert.deepEqual(sent, { action: "webhook", message: "Ship the notes", target: webhook });

  const linked = planQuickMessage({ message: "Hello", primaryWebhook: null });
  assert.deepEqual(linked, {
    action: "deep-link",
    message: "Hello",
    url: "grokbot://app/v1/prompt?text=Hello",
  });
  assert.equal(JSON.stringify(linked).includes("id="), false);
});

test("quick message copies an overlong prompt and does not build a link", () => {
  const message = "b".repeat(PROMPT_CHARACTER_LIMIT + 1);
  const plan = planQuickMessage({ message, primaryWebhook: null });
  assert.deepEqual(plan, { action: "copy-too-long", message });
  assert.equal("url" in plan, false);

  const viaWebhook = planQuickMessage({ message, primaryWebhook: webhook });
  assert.equal(viaWebhook.action, "webhook");
  if (viaWebhook.action === "webhook") assert.equal(viaWebhook.target, webhook);
});

test("quick message sends nothing when the message is blank", () => {
  assert.deepEqual(planQuickMessage({ message: "   ", primaryWebhook: webhook }), { action: "empty" });
  assert.deepEqual(planQuickMessage({ message: "", primaryWebhook: null }), { action: "empty" });
});

test("a drafted chat message is planned for immediate send to that bot", () => {
  const linked = planChatMessage({ message: "  Hello  ", method: "prompt-link", botId: "bob-id", webhook });
  assert.deepEqual(linked, {
    action: "deep-link",
    message: "Hello",
    url: "grokbot://app/v1/prompt?id=bob-id&text=Hello",
  });

  const background = planChatMessage({ message: "Hello", method: "webhook", botId: "ada-id", webhook });
  assert.deepEqual(background, { action: "webhook", message: "Hello", target: webhook });

  const blank = planChatMessage({ message: "  ", method: "webhook", botId: "ada-id", webhook });
  assert.deepEqual(blank, { action: "empty" });
});

test("chat subtitle says Enter sends the drafted message", () => {
  assert.equal(chatSectionSubtitle({ botCount: 2, draft: "" }), "2 bots");
  assert.equal(chatSectionSubtitle({ botCount: 1, draft: "   " }), "1 bot");
  assert.equal(chatSectionSubtitle({ botCount: 2, draft: "  Ship the notes  " }), 'Enter sends "Ship the notes"');
  assert.equal(
    chatSectionSubtitle({ botCount: 1, draft: "", notice: "local-unreadable" }),
    "Local data could not be read. Showing bots you added."
  );
  assert.equal(
    chatSectionSubtitle({ botCount: 4, draft: "Hello", notice: "local-unreadable" }),
    'Enter sends "Hello". Local data could not be read.'
  );

  const subtitle = chatSectionSubtitle({ botCount: 3, draft: "word ".repeat(40) });
  assert.match(subtitle, /^Enter sends "/);
  assert.equal(subtitle.endsWith('…"'), true);
  assert.equal(subtitle.includes("word ".repeat(40).trim()), false);
});

test("chat send falls back to a prompt link and refuses a shortened link", () => {
  const fallback = planChatSend({ message: "Hello", method: "webhook", botId: "bob-id", webhook: null });
  assert.equal(fallback.action, "deep-link");
  if (fallback.action === "deep-link") assert.match(fallback.url, /id=bob-id/);

  const longMessage = "c".repeat(PROMPT_CHARACTER_LIMIT + 5);
  const copied = planChatSend({ message: longMessage, method: "prompt-link", botId: "bob-id", webhook });
  assert.equal(copied.action, "copy-too-long");
  if (copied.action !== "copy-too-long") return;
  assert.equal(copied.message, longMessage);
  assert.equal(copied.chatUrl.includes("text="), false);
  assert.equal(copied.chatUrl.includes(longMessage), false);

  const background = planChatSend({ message: longMessage, method: "webhook", botId: "ada-id", webhook });
  assert.equal(background.action, "webhook");
});

test("shows the three empty screens and never invents a bot", () => {
  const missing: LocalReadResult = { status: "missing" };
  const unreadable: LocalReadResult = { status: "unreadable" };
  assert.equal(
    presentBots({ appInstalled: false, local: missing, manualBots: [], webhookIds: new Set() }).screen,
    "not-installed"
  );
  assert.equal(
    presentBots({ appInstalled: true, local: missing, manualBots: [], webhookIds: new Set() }).screen,
    "unreadable"
  );
  assert.equal(
    presentBots({ appInstalled: true, local: unreadable, manualBots: [], webhookIds: new Set() }).screen,
    "unreadable"
  );
  assert.equal(
    presentBots({ appInstalled: true, local: { status: "ok", bots: [] }, manualBots: [], webhookIds: new Set() })
      .screen,
    "add-bot"
  );

  const fallback = presentBots({
    appInstalled: true,
    local: unreadable,
    manualBots: [{ id: "manual-1", name: "Notes" }],
    webhookIds: new Set(["manual-1"]),
  });
  assert.equal(fallback.screen, "list");
  if (fallback.screen !== "list") return;
  assert.deepEqual(
    fallback.bots.map((bot) => bot.name),
    ["Notes"]
  );
  assert.equal(fallback.bots[0]?.hasWebhook, true);
  assert.equal(fallback.notice, "local-unreadable");
  assert.equal(JSON.stringify(fallback).includes("test-key"), false);
});

test("keeps real local bots and does not replace them with manual copies of the same id", () => {
  const listed = presentBots({
    appInstalled: true,
    local: {
      status: "ok",
      bots: [
        {
          id: "ada-id",
          name: "Ada",
          unreadCount: 2,
          pinned: true,
          lastMessagePreview: "Ready",
          messages: [{ role: "bot", text: "Ready" }],
        },
      ],
    },
    manualBots: [
      { id: "ada-id", name: "Wrong name" },
      { id: "extra-id", name: "Extra" },
    ],
    webhookIds: new Set(),
  });
  assert.equal(listed.screen, "list");
  if (listed.screen !== "list") return;
  assert.deepEqual(
    listed.bots.map((bot) => bot.name),
    ["Ada", "Extra"]
  );
  assert.equal(listed.bots[0]?.source, "local");
  assert.equal(listed.messagesById["ada-id"]?.[0]?.text, "Ready");
  assert.equal(listed.messagesById["extra-id"], undefined);
});

test("reads a bot id from a share link", () => {
  assert.equal(extractBotId("https://x.ai/bot/abc-123"), "abc-123");
  assert.equal(extractBotId("grokbot://app/v1/prompt?id=bot%2Fada&text=Hi"), "bot/ada");
  assert.equal(extractBotId("  plain-id  "), "plain-id");
  assert.equal(extractBotId("not an id"), null);
  assert.deepEqual(validateManualBot(" Ada ", "https://x.ai/bot/abc-123"), { name: "Ada", id: "abc-123" });
});

test("uses the spec's visible strings", () => {
  assert.equal(COPY.quickSent, "Message sent to Grok Bot");
  assert.equal(COPY.webhookAccepted, "Request accepted. Check the bot's chat for the reply.");
  assert.equal(COPY.botNotFound, "Bot not found");
  assert.equal(COPY.notInstalled, "Grok Bot is not installed");
  assert.equal(COPY.unreadable, "Couldn't load your Grok Bots");
  assert.equal(COPY.addBot, "Add Bot");
});
