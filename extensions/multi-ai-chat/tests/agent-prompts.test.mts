import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import type { PromptPreset } from "../src/lib/presets.ts";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith(".js") && context.parentURL?.includes("/src/")) {
      return nextResolve(`${specifier.slice(0, -3)}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});
const { buildPrompt, parseArgumentValues, parseInput, parseServiceCounts } =
  await import("../src/lib/agent-prompts.ts");

const saved: PromptPreset = {
  id: "saved",
  name: "News",
  template: "News about {topic}",
  serviceCounts: { chatgpt: 1, claude: 0, grok: 2, perplexity: 0, gemini: 0 },
  chatgpt: { model: "some-model", temporaryChat: true },
  browser: "com.apple.Safari",
  hotkey: "⌥N",
};

test("an update changes only the given fields", () => {
  assert.deepEqual(buildPrompt("saved", saved, {}), saved);
  assert.deepEqual(
    buildPrompt("saved", saved, {
      name: " Latest news ",
      serviceCounts: { grok: 0 },
      chatgpt: { temporaryChat: false, reasoningEffort: "high" },
      browser: "com.google.Chrome",
      hotkey: null,
    }),
    {
      id: "saved",
      name: "Latest news",
      template: saved.template,
      serviceCounts: { ...saved.serviceCounts, grok: 0 },
      chatgpt: { model: "some-model", reasoningEffort: "high" },
      browser: "com.google.Chrome",
    },
  );
  const cleared = buildPrompt("saved", saved, { chatgpt: null, browser: null });
  assert.equal("chatgpt" in cleared, false);
  assert.equal("browser" in cleared, false);
});

test("a new prompt opens only the services it names", () => {
  const prompt = { name: "New", template: "Hi", serviceCounts: { gemini: 1 } };
  assert.deepEqual(buildPrompt("new", undefined, prompt).serviceCounts, {
    chatgpt: 0,
    claude: 0,
    grok: 0,
    perplexity: 0,
    gemini: 1,
  });
});

test("invalid values are rejected instead of dropped", () => {
  for (const changes of [
    { name: " " },
    { template: 1 },
    { serviceCounts: { chatgpt: 6 } },
    { serviceCounts: { chatgpt: 0, grok: 0 } },
    { serviceCounts: { copilot: 1 } },
    { chatgpt: { reasoningEffort: "extreme" } },
    { chatgpt: { model: "not a slug" } },
    { gemini: { deepResearch: "yes" } },
    { browser: "Safari" },
    { hotkey: "x".repeat(41) },
  ]) {
    assert.throws(
      () => buildPrompt("saved", saved, changes),
      JSON.stringify(changes),
    );
  }
  assert.throws(() => parseInput({ title: "x" }, ["name"]), /title/);
  assert.throws(() => parseServiceCounts(undefined));
});

test("arguments must match the template", () => {
  assert.deepEqual(parseArgumentValues(saved.template, { topic: "AI" }), {
    topic: "AI",
  });
  assert.deepEqual(parseArgumentValues("Summarize {browser-url}"), {});
  assert.throws(() => parseArgumentValues(saved.template), /topic/);
  assert.throws(
    () => parseArgumentValues(saved.template, { topic: "AI", tpic: "x" }),
    /tpic/,
  );
});
