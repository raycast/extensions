import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { measure, preview } from "../src/preview.ts";

const require = createRequire(import.meta.url);
const { windowsManifest } = require("../scripts/raycast.cjs");

test("short previews compare graphemes, keep the original and escape Markdown", () => {
  assert.deepEqual(measure("cafe\u0301 👩‍💻"), { words: 1, characters: 6 });
  const result = preview("Hi", "Hi there!");
  assert.equal(result.wordCount, "1 → 2");
  assert.equal(result.characterCount, "2 → 9");
  assert.ok(result.markdown.includes("> Hi") && !result.markdown.includes("!["));
});

test("literal placeholders and prices cannot turn into display math", () => {
  const { markdown } = preview("Hi", "Dear [Name],\n$25 (USD)\n[Your Name]");
  assert.doesNotMatch(markdown, /\\[()[\]]|\$/);
  assert.match(markdown, /&#91;Your Name&#93;/);
  assert.match(markdown, /&#36;25 &#40;USD&#41;/);
});

test("compact layout considers both lengths and never truncates the rewrite", () => {
  const short = "a".repeat(300);
  const long = "b".repeat(20000);
  assert.equal(preview(short, "ok").compact, false);
  for (const [source, result] of [[short, long], [long, short], [short + "a", "ok"]]) {
    const { markdown, compact } = preview(source, result);
    assert.equal(compact, true);
    assert.match(markdown, /Words .*Characters/);
    assert.ok(markdown.includes(result));
    assert.doesNotMatch(markdown, /Original/);
  }
  assert.match(preview("Same", "Same").markdown, /No changes needed/);
});

test("Windows keeps the commands and HTTP providers without Apple settings", () => {
  const manifest = require("../package.json");
  const windows = windowsManifest(manifest);
  assert.deepEqual(windows.commands, manifest.commands);
  assert.doesNotMatch(JSON.stringify(windows.preferences), /apple|\/usr\/bin/i);
  const provider = windows.preferences.find((item) => item.name === "provider");
  assert.equal(provider.default, "ollama");
  assert.deepEqual(provider.data.map((item) => item.value), ["ollama", "openai-compatible"]);
  assert.equal(manifest.preferences.find((item) => item.name === "provider").default.macOS, "apple-fm");
});
