import assert from "node:assert/strict";
import { test } from "node:test";
import { renderPasswordMarkdown } from "./preview";

test("password markdown keeps the full value inside a fence and cannot close it", () => {
  const password = "a](https://evil.test/x) ![img](https://evil.test/p) <script>";
  const markdown = renderPasswordMarkdown(password);
  const lines = markdown.trimEnd().split("\n");
  assert.equal(lines[0], lines.at(-1));
  assert.match(lines[0] ?? "", /^`{3,}$/);
  assert.equal(lines.slice(1, -1).join("\n"), password);
  assert.equal(markdown.startsWith("!["), false);
  assert.equal(markdown.includes(`](${password}`), false);
});

test("a password that contains fences still renders as literal text", () => {
  const password = "```\nnot-a-heading";
  const markdown = renderPasswordMarkdown(password);
  const fence = markdown.slice(0, markdown.indexOf("\n"));
  assert.ok(fence.length > 3);
  assert.ok(markdown.includes(password));
  assert.equal(markdown.trimEnd().endsWith(fence), true);
});
