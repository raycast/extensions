import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { escapeHtml, renderCreatorCard, renderStandaloneHtml, safeAccent } from "../src/render.ts";

const templates = JSON.parse(readFileSync(new URL("../src/templates.json", import.meta.url), "utf8"));

test("58 templates split A18 B24 C16 with unique ids", () => {
  assert.equal(templates.length, 58);
  const counts = {};
  for (const t of templates) counts[t.pack] = (counts[t.pack] ?? 0) + 1;
  assert.deepEqual(counts, { A: 18, B: 24, C: 16 });
  assert.equal(new Set(templates.map((t) => t.id)).size, 58);
});

test("every template renders standalone HTML and creator card", () => {
  for (const t of templates) {
    const html = renderStandaloneHtml(t);
    assert.match(html, /<!doctype html>/i, t.id);
    assert.match(html, /lang="en"/, t.id);
    assert.ok(renderCreatorCard(t).includes(t.id), t.id);
  }
});

test("escaping and accent allowlist block injection", () => {
  assert.equal(escapeHtml(`<script>"x"</script>`), "&lt;script&gt;&quot;x&quot;&lt;/script&gt;");
  assert.equal(safeAccent("red;}</style><script>"), "#f59e0b");
  const evil = structuredClone(templates[0]);
  evil.fields.title = "<script>alert(1)</script>";
  evil.fields.accent = "red;}</style><script>alert(1)</script>";
  const html = renderStandaloneHtml(evil);
  assert.ok(!html.includes("<script>alert(1)</script>"));
});

test("template data contains no CJK", () => {
  assert.ok(!/[぀-ヿ㐀-鿿豈-﫿]/.test(JSON.stringify(templates)));
});
