import assert from "node:assert/strict";
import test from "node:test";
import { getQuotation, textCard } from "./text-card";
import { MyMindObjectSchema } from "./types";

test("quotations use the original prose and attribution", () => {
  const item = MyMindObjectSchema.parse({
    id: "q",
    created: "",
    modified: "",
    bumped: "",
    summary: "Summary",
    mainEntity: {
      "@type": ["Quotation"],
      author: { name: "Author" },
      content: {
        body: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "First " },
                { type: "text", text: "line" },
              ],
            },
            { type: "paragraph", content: [{ type: "text", text: "Second" }] },
          ],
        },
      },
    },
  });
  assert.deepEqual(getQuotation(item), { name: "Author", body: "First line\nSecond" });
  assert.equal(getQuotation({ ...item, mainEntity: undefined }), undefined);
});

test("preview text is escaped and only truncated when needed", () => {
  const preview = decodeURIComponent(textCard("A & B <test>", true)!);
  assert.match(preview, /A &amp; B &lt;test&gt;/);
  assert.doesNotMatch(preview, /…/);
  assert.match(decodeURIComponent(textCard("one\ntwo\nthree\nfour\nfive\nsix\nseven", false)!), /six…/);
  assert.equal(textCard(" ", false), undefined);
});
