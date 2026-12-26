import assert from "node:assert/strict";
import test from "node:test";

import { getCreateIssueValuesFromTemplate } from "../src/helpers/issueTemplates.ts";
import type { IssueTemplateResult } from "../src/api/getIssueTemplates.ts";

test("pre-fills description from top-level template.description when templateData has no description", () => {
  const template: IssueTemplateResult = {
    id: "tpl_123",
    name: "Bug Report",
    description: "### Steps to reproduce\n1. Open app\n2. Click button",
    type: "issue",
    templateData: {
      priority: 1,
    },
  };

  const values = getCreateIssueValuesFromTemplate(template);

  assert.equal(values.description, "### Steps to reproduce\n1. Open app\n2. Click button");
  assert.equal(values.priority, "1");
});

test("pre-fills description from templateData.description when present", () => {
  const template: IssueTemplateResult = {
    id: "tpl_456",
    name: "Feature Request",
    description: "Fallback description",
    type: "issue",
    templateData: {
      description: "Primary templateData description",
    },
  };

  const values = getCreateIssueValuesFromTemplate(template);

  assert.equal(values.description, "Primary templateData description");
});

test("falls back to default description when both templateData and top-level description are absent", () => {
  const template: IssueTemplateResult = {
    id: "tpl_789",
    name: "Empty Template",
    type: "issue",
    templateData: {},
  };

  const values = getCreateIssueValuesFromTemplate(template, { description: "Default fallback" });

  assert.equal(values.description, "Default fallback");
});

test("pre-fills description from templateData.descriptionData when there is no markdown description", () => {
  const text = (value: string, ...marks: string[]) => ({
    type: "text",
    text: value,
    marks: marks.map((type) => ({ type })),
  });
  const paragraph = (...content: unknown[]) => ({ type: "paragraph", content });
  const descriptionData = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 2 }, content: [text("User story")] },
      paragraph(text("As a "), text("user", "strong"), text(", I want "), text("speed", "em")),
      {
        type: "bullet_list",
        content: [
          {
            type: "list_item",
            content: [
              paragraph(text("One")),
              { type: "bullet_list", content: [{ type: "list_item", content: [paragraph(text("Nested"))] }] },
            ],
          },
          { type: "list_item", content: [paragraph(text("Two"))] },
        ],
      },
      {
        type: "todo_list",
        content: [
          { type: "todo_item", attrs: { done: true }, content: [paragraph(text("Done"))] },
          { type: "todo_item", attrs: { done: false }, content: [paragraph(text("Open"))] },
        ],
      },
      { type: "code_block", attrs: { language: "ts" }, content: [text("const a = 1;")] },
      paragraph({ type: "text", text: "Docs", marks: [{ type: "link", attrs: { href: "https://linear.app" } }] }),
    ],
  };
  const expected = [
    "## User story",
    "As a **user**, I want _speed_",
    "- One\n  - Nested\n- Two",
    "- [x] Done\n- [ ] Open",
    "```ts\nconst a = 1;\n```",
    "[Docs](https://linear.app)",
  ].join("\n\n");

  for (const data of [descriptionData, JSON.stringify(descriptionData)]) {
    const values = getCreateIssueValuesFromTemplate({
      id: "tpl_data",
      name: "User Story",
      description: "What this template is for",
      type: "issue",
      templateData: { descriptionData: data },
    });

    assert.equal(values.description, expected);
  }
});

const convert = (...content: unknown[]) =>
  getCreateIssueValuesFromTemplate({
    id: "tpl_convert",
    name: "Convert",
    type: "issue",
    templateData: { descriptionData: { type: "doc", content } },
  }).description;

test("skips malformed nodes in templateData.descriptionData", () => {
  const ok = { type: "paragraph", content: [null, { type: "text", text: "ok", marks: [null] }] };

  assert.equal(convert(null, "text", ok, { type: "paragraph", content: "text" }), "ok");
  assert.equal(convert({ type: "bullet_list", content: [null, { type: "list_item", content: [null, ok] }] }), "- ok");
});

test("limits heading levels to the ones Markdown has", () => {
  const heading = (level: unknown) =>
    convert({ type: "heading", attrs: { level }, content: [{ type: "text", text: "A" }] });

  assert.equal(heading(-1), "# A");
  assert.equal(heading(3), "### A");
  assert.equal(heading(9), "###### A");
  assert.equal(heading("x"), "# A");
});

test("escapes Markdown in plain text", () => {
  const cases: [text: string, expected: string][] = [
    ["**literal** and _literal_", "\\*\\*literal\\*\\* and \\_literal\\_"],
    ["Run `npm test` ~~now~~", "Run \\`npm test\\` \\~\\~now\\~\\~"],
    ["[text](url) and <your name>", "[text\\](url) and \\<your name>"],
    ["# Not a heading", "\\# Not a heading"],
    ["- Not a list", "\\- Not a list"],
    ["1. Not a list", "1\\. Not a list"],
    ["> Not a quote", "\\> Not a quote"],
    ["---", "\\---"],
    // These have no meaning in Markdown, so they stay readable.
    ["snake_case, 2 * 3, [Describe it], C:\\Users, #1, 1.5", "snake_case, 2 * 3, [Describe it], C:\\Users, #1, 1.5"],
    ["See https://linear.app/_docs_/*", "See https://linear.app/_docs_/*"],
  ];

  for (const [text, expected] of cases) {
    assert.equal(convert({ type: "paragraph", content: [{ type: "text", text }] }), expected);
  }
});

test("keeps backticks inside code", () => {
  const code = (text: string) =>
    convert({ type: "paragraph", content: [{ type: "text", text, marks: [{ type: "code" }] }] });

  assert.equal(code("a * b"), "`a * b`");
  assert.equal(code("a`b"), "``a`b``");
  assert.equal(code("`a`"), "`` `a` ``");
  assert.equal(
    convert({ type: "code_block", attrs: { language: "md" }, content: [{ type: "text", text: "```ts\na\n```" }] }),
    "````md\n```ts\na\n```\n````",
  );
});

test("ignores empty or malformed templateData.descriptionData", () => {
  for (const descriptionData of [null, "not json", {}, { type: "doc", content: [{ type: "paragraph" }] }]) {
    const values = getCreateIssueValuesFromTemplate({
      id: "tpl_empty",
      name: "Empty",
      description: "Fallback description",
      type: "issue",
      templateData: { descriptionData },
    });

    assert.equal(values.description, "Fallback description");
  }
});

test("uses templateData.descriptionData when templateData.description is empty, and keeps line breaks", () => {
  const lines = {
    type: "paragraph",
    content: [{ type: "text", text: "First" }, { type: "hard_break" }, { type: "text", text: "Second" }],
  };
  const values = getCreateIssueValuesFromTemplate({
    id: "tpl_breaks",
    name: "Line breaks",
    type: "issue",
    templateData: {
      description: "",
      descriptionData: { type: "doc", content: [lines, { type: "blockquote", content: [lines, lines] }] },
    },
  });

  assert.equal(
    values.description,
    ["First  ", "Second", "", "> First  ", "> Second", ">", "> First  ", "> Second"].join("\n"),
  );
});

test("keeps an explicitly empty templateData.description empty when there is no rich text", () => {
  const values = getCreateIssueValuesFromTemplate({
    id: "tpl_blank",
    name: "Blank",
    description: "What this template is for",
    type: "issue",
    templateData: { description: "" },
  });

  assert.equal(values.description, "");
});
