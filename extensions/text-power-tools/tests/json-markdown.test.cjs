const test = require("node:test");
const assert = require("node:assert/strict");

const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const { runDefinition } = require("../src/lib/execute.ts");
const {
  CONVERT_COMMANDS,
  convertDateTimeCommand,
  convertColorCommand,
  convertLineEndingsCommand,
  convertEncodingCommand,
  humanizeCommand,
  relativeTimeCommand,
  jsonTransformCommand,
  markdownToolsCommand,
} = require("../src/lib/registry/convert.ts");

function run(def, input, params = {}, settings = {}) {
  return runDefinition(def, {
    input,
    clipboard: "",
    params,
    settings: { ...DEFAULT_SETTINGS, ...settings },
  });
}

test("registry: convert.ts has 14 commands, cron option, and optionList customView", () => {
  assert.equal(CONVERT_COMMANDS.length, 14);
  assert.equal(jsonTransformCommand.id, "textPowerTools.jsonTransform");
  assert.equal(jsonTransformCommand.cliName, "cmd-json-transform");
  assert.equal(jsonTransformCommand.lineBased, false);
  assert.equal(markdownToolsCommand.id, "textPowerTools.markdownTools");
  assert.equal(markdownToolsCommand.cliName, "cmd-markdown-tools");
  assert.equal(markdownToolsCommand.lineBased, false);

  const optionListCommands = [
    convertDateTimeCommand,
    convertColorCommand,
    convertLineEndingsCommand,
    convertEncodingCommand,
    humanizeCommand,
    relativeTimeCommand,
    jsonTransformCommand,
    markdownToolsCommand,
  ];
  for (const cmd of optionListCommands) {
    assert.equal(cmd.customView, "optionList", `expected customView="optionList" on ${cmd.id}`);
  }

  const humanizeModeParam = humanizeCommand.parameters.find((p) => p.name === "mode");
  assert.ok(humanizeModeParam.options.some((o) => o.value === "cron"));
});

// ---------------------------------------------------------------------------
// JSON Power Tools
// ---------------------------------------------------------------------------

test("jsonTransform flatten & unflatten: round-trip nested objects and arrays", () => {
  const input = JSON.stringify({
    user: {
      name: "Alice",
      roles: ["admin", { scope: "read" }],
      active: true,
      meta: null,
    },
    emptyObj: {},
    emptyArr: [],
  });

  const flat = run(jsonTransformCommand, input, { mode: "flatten" });
  const flatParsed = JSON.parse(flat.output);
  assert.deepEqual(flatParsed, {
    "user.name": "Alice",
    "user.roles.0": "admin",
    "user.roles.1.scope": "read",
    "user.active": true,
    "user.meta": null,
    emptyObj: {},
    emptyArr: [],
  });
  assert.match(flat.message, /7 keys/);

  const unflat = run(jsonTransformCommand, flat.output, { mode: "unflatten" });
  assert.deepEqual(JSON.parse(unflat.output), JSON.parse(input));
});

test("jsonTransform flatten & unflatten: empty {} / [] and top-level array round-trip", () => {
  assert.equal(run(jsonTransformCommand, "{}", { mode: "flatten" }).output, "{}");
  assert.equal(run(jsonTransformCommand, "[]", { mode: "flatten" }).output, "[]");
  assert.equal(run(jsonTransformCommand, "{}", { mode: "unflatten" }).output, "{}");
  assert.equal(run(jsonTransformCommand, "[]", { mode: "unflatten" }).output, "[]");

  const arr = JSON.stringify([{ a: 1 }, { a: 2 }]);
  const flat = run(jsonTransformCommand, arr, { mode: "flatten" });
  assert.deepEqual(JSON.parse(flat.output), { "0.a": 1, "1.a": 2 });
  const unflat = run(jsonTransformCommand, flat.output, { mode: "unflatten" });
  assert.deepEqual(JSON.parse(unflat.output), JSON.parse(arr));
});

test("jsonTransform unflatten: guards against prototype pollution keys", () => {
  assert.throws(
    () => run(jsonTransformCommand, '{"__proto__.polluted": true}', { mode: "unflatten" }),
    /Unsafe key "__proto__"/,
  );
  assert.throws(
    () => run(jsonTransformCommand, '{"a.constructor.prototype.x": 1}', { mode: "unflatten" }),
    /Unsafe key "constructor"/,
  );
  assert.throws(
    () => run(jsonTransformCommand, '{"prototype.x": 1}', { mode: "unflatten" }),
    /Unsafe key "prototype"/,
  );
  assert.equal({}.polluted, undefined);
});

test("jsonTransform jsonToCsv: union headers, single object, RFC-4180 quoting, nested values", () => {
  const arr = JSON.stringify([
    { id: 1, name: 'Alice, "Jr."', note: "line1\nline2", tags: ["a", "b"] },
    { id: 2, name: "Bob", extra: true, meta: { k: "v" }, note: null },
  ]);
  const res = run(jsonTransformCommand, arr, { mode: "jsonToCsv" });
  assert.equal(
    res.output,
    [
      "id,name,note,tags,extra,meta",
      '1,"Alice, ""Jr.""","line1\nline2","[""a"",""b""]",,',
      '2,Bob,, ,true,"{""k"":""v""}"'.replace(" ,", ","),
    ].join("\n"),
  );
  assert.match(res.message, /2 rows × 6 columns/);

  // Single object wrapped as 1 row
  const single = run(jsonTransformCommand, '{"a":1,"b":"hi, there"}', { mode: "jsonToCsv" });
  assert.equal(single.output, 'a,b\n1,"hi, there"');

  // Empty array
  assert.equal(run(jsonTransformCommand, "[]", { mode: "jsonToCsv" }).output, "");
  assert.throws(() => run(jsonTransformCommand, "[1,2,3]", { mode: "jsonToCsv" }), /array of objects/);
  assert.throws(() => run(jsonTransformCommand, '"hello"', { mode: "jsonToCsv" }), /JSON object or an array/);
});

test("jsonTransform csvToJson: RFC-4180, embedded commas/newlines/quotes, auto-typing & leading zeros", () => {
  const csv = [
    "id,zip,active,empty,score,sci,note",
    '1,01234,true,,0,1e3,"hello, ""world""\nline2"',
    "2,00,false,null,-3.14,-01,plain",
    "",
  ].join("\r\n");

  const res = run(jsonTransformCommand, csv, { mode: "csvToJson" });
  const parsed = JSON.parse(res.output);
  assert.deepEqual(parsed, [
    {
      id: 1,
      zip: "01234",
      active: true,
      empty: "",
      score: 0,
      sci: 1000,
      note: 'hello, "world"\nline2',
    },
    {
      id: 2,
      zip: "00",
      active: false,
      empty: null,
      score: -3.14,
      sci: "-01",
      note: "plain",
    },
  ]);
  assert.match(res.message, /2 rows/);

  assert.throws(() => run(jsonTransformCommand, 'a,b\n"unclosed', { mode: "csvToJson" }), /unclosed quoted field/i);
  assert.throws(() => run(jsonTransformCommand, "__proto__,a\n1,2", { mode: "csvToJson" }), /Unsafe column header/);
});

test("jsonTransform jsonToTypeScript: optional fields, unions, non-identifier keys, nested interfaces", () => {
  const sample = JSON.stringify({
    id: 1,
    "kebab-key": "ok",
    "123": true,
    empty: {},
    items: [
      { name: "A", count: 1, value: 10 },
      { name: "B", value: "ten", extra: false },
    ],
    mixed: [1, "two", null],
  });

  const res = run(jsonTransformCommand, sample, { mode: "jsonToTypeScript" });
  assert.ok(res.output.includes("export interface Root {"));
  assert.ok(res.output.includes("id: number;"));
  assert.ok(res.output.includes('"kebab-key": string;'));
  assert.ok(res.output.includes('"123": boolean;'));
  assert.ok(res.output.includes("empty: Record<string, unknown>;"));
  assert.ok(res.output.includes("items: Item[];"));
  assert.ok(res.output.includes("mixed: (string | number | null)[];"));
  assert.ok(res.output.includes("export interface Item {"));
  assert.ok(res.output.includes("name: string;"));
  assert.ok(res.output.includes("count?: number;"));
  assert.ok(res.output.includes("value: string | number;"));
  assert.ok(res.output.includes("extra?: boolean;"));

  // Root array of objects
  const rootArr = run(jsonTransformCommand, '[{"a":1},{"a":2,"b":"x"}]', { mode: "jsonToTypeScript" });
  assert.ok(rootArr.output.includes("export type Root = RootItem[];"));
  assert.ok(rootArr.output.includes("b?: string;"));

  // Empty object root
  assert.equal(run(jsonTransformCommand, "{}", { mode: "jsonToTypeScript" }).output, "export interface Root {}");
});

test("jsonTransform: invalid JSON errors and empty input", () => {
  assert.equal(run(jsonTransformCommand, "", { mode: "flatten" }).output, "");
  for (const mode of ["flatten", "unflatten", "jsonToCsv", "jsonToTypeScript"]) {
    assert.throws(() => run(jsonTransformCommand, "{bad", { mode }), /Invalid JSON/);
  }
});

// ---------------------------------------------------------------------------
// Markdown Tools
// ---------------------------------------------------------------------------

test("markdownTools mdToHtml: headings, formatting, lists, tables, blockquotes, links/images, hr", () => {
  const md = [
    "# Title",
    "",
    "Hello **bold**, __strong__, *em*, _it_, ~~gone~~, snake_case_ok, and `a < b & c`.",
    "",
    "Visit [Docs](https://example.com/a_(b)) and ![Logo](https://example.com/logo.png \"Logo\").",
    "",
    "> Quoted text",
    ">",
    "> Second line",
    "",
    "---",
    "",
    "- one",
    "  - nested",
    "- two",
    "",
    "1. first",
    "2. second",
    "",
    "| Name | Score |",
    "| :--- | ---: |",
    "| Alice | 10 |",
    "| Bob \\| Jr | 20 |",
  ].join("\n");

  const { output } = run(markdownToolsCommand, md, { mode: "mdToHtml" });
  assert.ok(output.includes("<h1>Title</h1>"));
  assert.ok(output.includes("<strong>bold</strong>"));
  assert.ok(output.includes("<strong>strong</strong>"));
  assert.ok(output.includes("<em>em</em>"));
  assert.ok(output.includes("<em>it</em>"));
  assert.ok(output.includes("<del>gone</del>"));
  assert.ok(output.includes("snake_case_ok"));
  assert.ok(output.includes("<code>a &lt; b &amp; c</code>"));
  assert.ok(output.includes('<a href="https://example.com/a_(b)">Docs</a>'));
  assert.ok(output.includes('<img src="https://example.com/logo.png" alt="Logo" title="Logo">'));
  assert.ok(output.includes("<blockquote>\n<p>Quoted text</p>\n\n<p>Second line</p>\n</blockquote>"));
  assert.ok(output.includes("<hr>"));
  assert.ok(output.includes("<ul>\n<li>one\n<ul>\n<li>nested</li>\n</ul></li>\n<li>two</li>\n</ul>"));
  assert.ok(output.includes("<ol>\n<li>first</li>\n<li>second</li>\n</ol>"));
  assert.ok(output.includes('<table>\n<thead>\n<tr><th style="text-align: left">Name</th><th style="text-align: right">Score</th></tr>\n</thead>'));
  assert.ok(output.includes('<td style="text-align: left">Bob | Jr</td>'));
});

test("markdownTools mdToHtml: fenced code blocks with HTML escaping and 4-backtick fences", () => {
  const md = [
    "```html",
    '<div class="x">&amp;</div>',
    "```",
    "",
    "````markdown",
    "```js",
    "const a = 1;",
    "```",
    "````",
  ].join("\n");

  const { output } = run(markdownToolsCommand, md, { mode: "mdToHtml" });
  assert.ok(output.includes('<pre><code class="language-html">&lt;div class=&quot;x&quot;&gt;&amp;amp;&lt;/div&gt;</code></pre>'));
  assert.ok(output.includes('<pre><code class="language-markdown">```js\nconst a = 1;\n```</code></pre>'));
});

test("markdownTools htmlToMd: round-trip elements, entities, nested lists, code, table", () => {
  const html = [
    "<!-- comment -->",
    "<script>alert(1)</script>",
    "<h2>Section &amp; Title</h2>",
    '<p>Hello <strong>bold</strong>, <em>italic</em>, <del>old</del>, and <code>&lt;tag&gt;</code>.</p>',
    '<p>See <a href="https://example.com">Example</a> and <img alt="Pic" src="https://example.com/p.png" />.</p>',
    "<blockquote><p>Wise &quot;words&quot; &copy; 2026</p></blockquote>",
    "<ul><li>One<ul><li>Sub</li></ul></li><li>Two</li></ul>",
    "<ol><li>Alpha</li><li>Beta</li></ol>",
    '<pre><code class="language-ts">const x = a &lt; b &amp;&amp; c;</code></pre>',
    "<table><thead><tr><th>Key</th><th>Val</th></tr></thead><tbody><tr><td>a</td><td>b</td></tr></tbody></table>",
    "<hr>",
    "<p>Line1<br>Line2</p>",
  ].join("\n");

  const { output } = run(markdownToolsCommand, html, { mode: "htmlToMd" });
  assert.ok(!output.includes("comment"));
  assert.ok(!output.includes("alert(1)"));
  assert.ok(output.includes("## Section & Title"));
  assert.ok(output.includes("**bold**"));
  assert.ok(output.includes("*italic*"));
  assert.ok(output.includes("~~old~~"));
  assert.ok(output.includes("`<tag>`"));
  assert.ok(output.includes("[Example](https://example.com)"));
  assert.ok(output.includes("![Pic](https://example.com/p.png)"));
  assert.ok(output.includes('> Wise "words" © 2026'));
  assert.ok(output.includes("- One\n  - Sub\n- Two"));
  assert.ok(output.includes("1. Alpha\n2. Beta"));
  assert.ok(output.includes("```ts\nconst x = a < b && c;\n```"));
  assert.ok(output.includes("| Key | Val |\n| --- | --- |\n| a | b |"));
  assert.ok(output.includes("---"));
  assert.ok(output.includes("Line1\nLine2"));

  // Ensure no double-decoding of &amp;lt; inside code blocks
  const entityCode = run(markdownToolsCommand, "<pre><code>&amp;lt;div&amp;gt;</code></pre>", { mode: "htmlToMd" });
  assert.equal(entityCode.output, "```\n&lt;div&gt;\n```");
});

test("markdownTools stripMarkdown: removes formatting cleanly", () => {
  const md = [
    "# Heading",
    "",
    "Text with **bold**, *italic*, ~~strike~~, ``a `b` c``, [Docs](https://example.com), ![Alt](img.png), snake_case.",
    "",
    "> Quote line",
    "- bullet item",
    "1. ordered item",
    "",
    "| Col A | Col B |",
    "| --- | --- |",
    "| 1 | 2 |",
    "",
    "```js",
    "const x = 1;",
    "```",
  ].join("\n");

  const { output } = run(markdownToolsCommand, md, { mode: "stripMarkdown" });
  assert.equal(
    output,
    [
      "Heading",
      "",
      "Text with bold, italic, strike, a `b` c, Docs, Alt, snake_case.",
      "",
      "Quote line",
      "bullet item",
      "ordered item",
      "",
      "Col A Col B",
      "1 2",
      "",
      "const x = 1;",
    ].join("\n"),
  );
});

test("markdownTools extractLinks: inline, reference, bare URLs, skips images, reports count", () => {
  const md = [
    "Read [Docs](https://example.com/docs_(v2)) and ![Logo](https://example.com/logo.png).",
    "Also check [Guide][guide] and bare https://news.example.com/post. Or www.example.org,",
    "",
    "[guide]: https://example.com/guide",
    "[unused]: https://example.com/unused",
  ].join("\n");

  const res = run(markdownToolsCommand, md, { mode: "extractLinks" });
  assert.equal(
    res.output,
    [
      "Docs — https://example.com/docs_(v2)",
      "Guide — https://example.com/guide",
      "https://news.example.com/post",
      "https://www.example.org",
      "unused — https://example.com/unused",
    ].join("\n"),
  );
  assert.match(res.message, /5 links/);

  const none = run(markdownToolsCommand, "plain text only", { mode: "extractLinks" });
  assert.equal(none.output, "");
  assert.match(none.message, /No links found/);
});

test("markdownTools extractCodeBlocks: handles multiple blocks and 4-backtick fences", () => {
  const md = [
    "Intro",
    "",
    "```js",
    "const a = 1;",
    "```",
    "",
    "````markdown",
    "```py",
    "print(1)",
    "```",
    "````",
    "",
    "~~~sh",
    "echo hi",
    "~~~",
  ].join("\n");

  const res = run(markdownToolsCommand, md, { mode: "extractCodeBlocks" });
  assert.equal(res.output, "const a = 1;\n\n```py\nprint(1)\n```\n\necho hi");
  assert.match(res.message, /3 code blocks/);

  const none = run(markdownToolsCommand, "just prose", { mode: "extractCodeBlocks" });
  assert.equal(none.output, "");
  assert.match(none.message, /No code blocks found/);
});

test("Phase 5: markdownTools generateToc skips fenced code blocks and respects maxDepth", () => {
  const md = [
    "# Intro",
    "",
    "## Setup",
    "",
    "```bash",
    "# This is a bash comment, not a heading",
    "echo hi",
    "```",
    "",
    "~~~md",
    "## Not a heading either",
    "~~~",
    "",
    "### Details",
    "",
    "#### Too Deep",
    "",
    "## Setup",
  ].join("\n");

  const res = run(markdownToolsCommand, md, { mode: "generateToc", maxDepth: "3" });
  assert.equal(
    res.output,
    [
      "- [Intro](#intro)",
      "  - [Setup](#setup)",
      "    - [Details](#details)",
      "  - [Setup](#setup-1)",
    ].join("\n"),
  );
  assert.equal(markdownToolsCommand.parameters.find((p) => p.name === "maxDepth").inline, false);
  assert.throws(() => run(markdownToolsCommand, "# H1", { mode: "generateToc", maxDepth: "7" }));
});
