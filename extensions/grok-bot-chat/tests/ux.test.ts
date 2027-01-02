import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");

test("command arguments split quick message and chat", async () => {
  const manifest = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8")) as {
    commands: Array<{
      name: string;
      description: string;
      mode: string;
      arguments?: Array<{ name: string; placeholder: string; type: string; required: boolean }>;
    }>;
  };
  const quick = manifest.commands.find((command) => command.name === "quick-message");
  const chat = manifest.commands.find((command) => command.name === "chat-with-bot");
  assert.ok(quick);
  assert.ok(chat);

  assert.equal(quick.mode, "no-view");
  assert.equal(quick.description, "Sends a message directly to your primary Grok Bot from the Raycast search bar.");
  assert.deepEqual(quick.arguments, [
    { name: "message", placeholder: "Message", type: "text", required: true },
  ]);

  assert.equal(chat.mode, "view");
  assert.deepEqual(chat.arguments, [
    { name: "prompt", placeholder: "Message", type: "text", required: false },
    { name: "bot", placeholder: "Bot (optional)", type: "text", required: false },
  ]);
});

test("quick message does not resolve a bot argument", async () => {
  const source = await readFile(path.join(SRC, "quick-message.tsx"), "utf8");
  const plan = await readFile(path.join(SRC, "lib", "quick-plan.ts"), "utf8");
  assert.doesNotMatch(source, /arguments\.bot|botQuery|match-bot|loadQuickContext/);
  assert.match(source, /primaryWebhookFromPreferences/);
  assert.match(plan, /buildPromptDeepLink\(message\)/);
  assert.doesNotMatch(plan, /botQuery|resolveBotQuery|not-found|ambiguous/);
  await assert.rejects(readFile(path.join(SRC, "lib", "match-bot.ts"), "utf8"));
});

test("chat filters on the bot argument and Enter sends a drafted message", async () => {
  const chat = await readFile(path.join(SRC, "chat-with-bot.tsx"), "utf8");
  assert.match(chat, /const draft = \(props\.arguments\.prompt \?\? ""\)\.trim\(\)/);
  assert.match(chat, /useState\(props\.arguments\.bot \?\? ""\)/);
  assert.match(chat, /searchText=\{searchText\}/);
  assert.match(chat, /onSearchTextChange=\{setSearchText\}/);
  assert.match(chat, /filtering=\{true\}/);
  assert.match(chat, /chatSectionSubtitle/);

  const actions = await readFile(path.join(SRC, "components", "bot-actions.tsx"), "utf8");
  assert.match(actions, /planChatMessage/);
  assert.match(actions, /performChatPlan/);
  assert.match(actions, /title="Edit Message Before Sending"/);
  assert.match(actions, /modifiers: \["cmd", "shift"\], key: "return"/);
  const directSend = actions.indexOf("void sendDraft");
  const editForm = actions.indexOf("Edit Message Before Sending");
  const composeOnly = actions.indexOf('title="Send Message"');
  assert.ok(directSend > composeOnly);
  assert.ok(editForm > directSend);
  assert.doesNotMatch(actions.slice(0, editForm), /SendMessageForm bot=\{bot\} initialMessage=\{trimmedDraft\}/);
});
