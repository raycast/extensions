import assert from "node:assert/strict";
import { test } from "node:test";
import { PROMPT_CHARACTER_LIMIT } from "../src/lib/constants";
import { buildChatDeepLink, buildPromptDeepLink } from "../src/lib/deep-link";

test("encodes the prompt and the bot id", () => {
  const link = buildPromptDeepLink("Hello world", "bot/ada");
  assert.equal(link.ok, true);
  if (!link.ok) return;
  assert.equal(link.url, "grokbot://app/v1/prompt?id=bot%2Fada&text=Hello%20world");
  const parsed = new URL(link.url);
  assert.equal(parsed.protocol, "grokbot:");
  assert.equal(parsed.searchParams.get("text"), "Hello world");
  assert.equal(parsed.searchParams.get("id"), "bot/ada");
  assert.equal(link.url.includes("+"), false);
});

test("omits the id when the message goes to the primary bot", () => {
  const link = buildPromptDeepLink("Café", undefined);
  assert.equal(link.ok, true);
  if (!link.ok) return;
  assert.equal(link.url.includes("id="), false);
  assert.equal(new URL(link.url).searchParams.get("text"), "Café");
});

test("accepts exactly 1,000 characters and refuses anything longer", () => {
  const exact = "a".repeat(PROMPT_CHARACTER_LIMIT);
  const exactLink = buildPromptDeepLink(exact, "ada");
  assert.equal(exactLink.ok, true);
  if (exactLink.ok) assert.equal(new URL(exactLink.url).searchParams.get("text"), exact);

  const tooLong = `${exact}!`;
  const refused = buildPromptDeepLink(tooLong, "ada");
  assert.deepEqual(refused, { ok: false, reason: "too-long" });
  assert.equal("url" in refused, false);
  assert.equal(JSON.stringify(refused).includes(tooLong.slice(0, 20)), false);
});

test("refuses an empty prompt", () => {
  assert.deepEqual(buildPromptDeepLink("", "ada"), { ok: false, reason: "empty" });
});

test("opens a chat without putting the message in the link", () => {
  const secret = "do not put this in the chat link";
  const url = buildChatDeepLink("ada id");
  assert.equal(url, "grokbot://app/v1/prompt?id=ada%20id");
  assert.equal(url.includes(secret), false);
  assert.equal(url.includes("text="), false);
  assert.equal(buildChatDeepLink(), "grokbot://app/v1/prompt");
});
