import assert from "node:assert/strict";
import { test } from "node:test";
import { BUILTIN_TEMPLATES } from "../src/lib/settings.ts";
import { messageText } from "../src/lib/conversation.ts";
import {
  askSelectedStart,
  chatStart,
  templateStart,
} from "../src/lib/workflow.ts";

test("launch queries auto-submit only when meaningful", () => {
  assert.deepEqual(chatStart("  ask this  "), { question: "ask this" });
  assert.deepEqual(chatStart("  "), { question: undefined });
});

test("Ask Selected does not silently send a bare query when selection is missing", () => {
  const missing = askSelectedStart("Explain", undefined);
  assert.equal(missing.question, undefined);
  assert.equal(missing.initialDraft, "Explain");
  assert.match(missing.notice ?? "", /No selected text/);
  const selected = askSelectedStart("Explain", { text: "  original\n" });
  assert.equal(selected.question, "Explain");
  assert.equal(selected.context, "  original\n");
  assert.equal(
    askSelectedStart(undefined, { text: "Original" }).question,
    undefined,
  );
});

test("selected text preserves its original whitespace in the user question", () => {
  assert.equal(
    messageText({ question: "Explain", context: "  selected\ntext\n" }),
    "Explain\n\nSelected text:\n  selected\ntext\n",
  );
  assert.equal(messageText({ question: "Explain" }), "Explain");
});

test("quick templates preserve source text and support manual input, language, and assigned profiles", () => {
  const template = {
    ...BUILTIN_TEMPLATES.find((item) => item.id === "translate")!,
    profileId: "translation-model",
  };
  const plan = templateStart(template, "中文", { text: " Source\n" });
  assert.equal(plan.question, " Source\n");
  assert.match(plan.instructions ?? "", /中文/);
  assert.equal(plan.profileId, "translation-model");
  const manual = templateStart(template, "", undefined);
  assert.equal(manual.question, undefined);
  assert.match(manual.instructions ?? "", /English/);
  assert.match(manual.notice ?? "", /No selected text/);
});
