const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/markdown.ts"), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
const markdown = {};
new Function("exports", outputText)(markdown);
const { escapeMarkdown } = markdown;

test("parentheses aren't turned into LaTeX delimiters", () => {
  assert.equal(escapeMarkdown("112 pages restantes (estimation)"), "112 pages restantes (estimation)");
  assert.doesNotMatch(escapeMarkdown("[1] (2)"), /\\[([]/);
});

test("Markdown syntax stays literal", () => {
  assert.equal(escapeMarkdown("*bold* [link](url)"), "\\*bold\\* [link\\](url)");
  assert.equal(escapeMarkdown("# 1. a_b"), "\\# 1\\. a\\_b");
});
