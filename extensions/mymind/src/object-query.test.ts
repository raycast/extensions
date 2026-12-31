import { strict as assert } from "node:assert";
import test from "node:test";
import { MyMindObjectSchema } from "./types";
import { buildObjectQuery, matchesLocalFilter } from "./object-query";

test("buildObjectQuery combines type filter and search text", () => {
  assert.equal(buildObjectQuery("design systems", "image"), "type:image && design systems");
});

test("buildObjectQuery omits empty parts", () => {
  assert.equal(buildObjectQuery("", "all"), undefined);
  assert.equal(buildObjectQuery("notes", "all"), "notes");
  assert.equal(buildObjectQuery("", "pdf"), "type:pdf");
});

test("buildObjectQuery prepends a prefix when provided", () => {
  assert.equal(buildObjectQuery("sunset", "all", "space:design"), "space:design && sunset");
});

test("buildObjectQuery preserves advanced mymind syntax", () => {
  assert.equal(
    buildObjectQuery('tag:design && site:vercel.com || "voice agents"', "all"),
    'tag:design && site:vercel.com || "voice agents"',
  );
});

test("local filtering finds a displayed quote author even when absent from the title and body", () => {
  const item = MyMindObjectSchema.parse({
    id: "quote",
    created: "",
    modified: "",
    bumped: "",
    title: "Original title",
    mainEntity: {
      "@type": "Quotation",
      author: { name: "Ada Lovelace" },
      content: { body: "A short quotation" },
    },
  });
  assert.equal(matchesLocalFilter(item, "lovelace"), true);
  assert.equal(matchesLocalFilter(item, "quotation"), true);
  assert.equal(matchesLocalFilter(item, "original"), true);
  assert.equal(matchesLocalFilter(item, "unrelated"), false);
});
