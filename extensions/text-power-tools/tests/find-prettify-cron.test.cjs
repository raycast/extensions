const test = require("node:test");
const assert = require("node:assert/strict");

const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const { runDefinition } = require("../src/lib/execute.ts");
const { findAndReplace } = require("../src/lib/transforms/findReplace.ts");
const {
  SANITIZE_COMMANDS,
  trimLinesCommand,
  cleanWhitespaceCommand,
  sanitizeTextCommand,
  unicodeNormalizeCommand,
  findReplaceCommand,
} = require("../src/lib/registry/sanitize.ts");
const { detectCodeLanguage, prettifyMinify } = require("../src/lib/transforms/prettify.ts");
const { prettifyMinifyCommand } = require("../src/lib/registry/prettify.ts");
const { humanizeCron, humanizeText } = require("../src/lib/transforms/humanize.ts");

function run(def, input, params = {}) {
  return runDefinition(def, {
    input,
    clipboard: "",
    params,
    settings: { ...DEFAULT_SETTINGS },
  });
}

// ---------------------------------------------------------------------------
// Registry metadata
// ---------------------------------------------------------------------------

test("sanitize & prettify registry metadata and optionList customView", () => {
  assert.equal(trimLinesCommand.customView, "optionList");
  assert.equal(cleanWhitespaceCommand.customView, "optionList");
  assert.equal(sanitizeTextCommand.customView, "optionList");
  assert.equal(unicodeNormalizeCommand.customView, "optionList");
  assert.ok(trimLinesCommand.parameters.length > 0);
  assert.ok(cleanWhitespaceCommand.parameters.length > 0);
  assert.ok(sanitizeTextCommand.parameters.length > 0);
  assert.ok(unicodeNormalizeCommand.parameters.length > 0);

  assert.ok(SANITIZE_COMMANDS.includes(findReplaceCommand));
  assert.equal(findReplaceCommand.id, "textPowerTools.findReplace");
  assert.equal(findReplaceCommand.cliName, "cmd-find-replace");
  assert.equal(findReplaceCommand.category, "Sanitize");
  assert.equal(findReplaceCommand.kind, "transform");
  assert.equal(findReplaceCommand.lineBased, false);
  const findParam = findReplaceCommand.parameters.find((p) => p.name === "find");
  const replaceParam = findReplaceCommand.parameters.find((p) => p.name === "replace");
  const modeParam = findReplaceCommand.parameters.find((p) => p.name === "mode");
  assert.equal(findParam.required, true);
  assert.equal(findParam.historyKey, "findReplace.find");
  assert.equal(replaceParam.required, false);
  assert.equal(replaceParam.historyKey, "findReplace.replace");
  assert.equal(modeParam.defaultValue, "literal");
  assert.deepEqual(
    modeParam.options.map((o) => o.value),
    ["literal", "literalInsensitive", "regex", "regexInsensitive", "regexMultiline"],
  );

  assert.equal(prettifyMinifyCommand.customView, "optionList");
  const langParam = prettifyMinifyCommand.parameters.find((p) => p.name === "language");
  assert.deepEqual(
    langParam.options.map((o) => o.value),
    ["json", "sql", "javascript", "html", "css", "xml"],
  );
});

// ---------------------------------------------------------------------------
// Find & Replace
// ---------------------------------------------------------------------------

test("findAndReplace: literal mode escapes metacharacters and keeps $ literal", () => {
  const res = findAndReplace("price is $1.00 and a+b = $1.00", "$1.00", "$& (USD)", "literal");
  assert.equal(res.output, "price is $& (USD) and a+b = $& (USD)");
  assert.equal(res.message, "Replaced 2 matches");

  const single = run(findReplaceCommand, "a.b axb a.b", { find: "a.b", replace: "X", mode: "literal" });
  assert.equal(single.output, "X axb X");
  assert.equal(single.message, "Replaced 2 matches");

  const one = findAndReplace("only one here", "one", "TWO", "literal");
  assert.equal(one.output, "only TWO here");
  assert.equal(one.message, "Replaced 1 match");
});

test("findAndReplace: literalInsensitive mode", () => {
  const res = findAndReplace("Foo foo FOO bar", "foo", "baz", "literalInsensitive");
  assert.equal(res.output, "baz baz baz bar");
  assert.equal(res.message, "Replaced 3 matches");
});

test("findAndReplace: replacement unescaping \\n, \\r, \\t, \\\\", () => {
  const res = findAndReplace("a,b,c", ",", "\\n\\t", "literal");
  assert.equal(res.output, "a\n\tb\n\tc");
  assert.equal(res.message, "Replaced 2 matches");

  const escapedSlash = findAndReplace("x", "x", "\\\\n\\r\\\\", "literal");
  assert.equal(escapedSlash.output, "\\n\r\\");
});

test("findAndReplace: regex captures, named groups, $&, $$", () => {
  const cap = findAndReplace("John Doe, Jane Smith", "(\\w+) (\\w+)", "$2, $1", "regex");
  assert.equal(cap.output, "Doe, John, Smith, Jane");
  assert.equal(cap.message, "Replaced 2 matches");

  const named = findAndReplace("2026-12-27", "(?<y>\\d{4})-(?<m>\\d{2})-(?<d>\\d{2})", "$<d>/$<m>/$<y>", "regex");
  assert.equal(named.output, "27/12/2026");
  assert.equal(named.message, "Replaced 1 match");

  const special = findAndReplace("cat", "cat", "[$&]=$$5", "regex");
  assert.equal(special.output, "[cat]=$5");
});

test("findAndReplace: regexInsensitive and regexMultiline", () => {
  const ci = findAndReplace("Error: x\nerror: y", "error", "WARN", "regexInsensitive");
  assert.equal(ci.output, "WARN: x\nWARN: y");
  assert.equal(ci.message, "Replaced 2 matches");

  const ml = findAndReplace("alpha\nbeta\ngamma", "^", "- ", "regexMultiline");
  assert.equal(ml.output, "- alpha\n- beta\n- gamma");
  assert.equal(ml.message, "Replaced 3 matches");
});

test("findAndReplace: zero-length regex matches do not infinite loop", () => {
  const lookahead = findAndReplace("aba", "(?=a)", "!", "regex");
  assert.equal(lookahead.output, "!ab!a");
  assert.equal(lookahead.message, "Replaced 2 matches");

  const star = findAndReplace("aba", "a*", "X", "regex");
  assert.equal(star.output, "XXbXX");
  assert.equal(star.message, "Replaced 4 matches");

  const emptyInput = findAndReplace("", ".*", "hi", "regex");
  assert.equal(emptyInput.output, "hi");
  assert.equal(emptyInput.message, "Replaced 1 match");
});

test("findAndReplace: empty find and invalid regex throw clear errors", () => {
  assert.throws(() => findAndReplace("abc", "", "x", "literal"), /empty/i);
  assert.throws(() => findAndReplace("abc", "[unclosed", "x", "regex"), /invalid regex/i);
});

// ---------------------------------------------------------------------------
// CSS prettify & minify
// ---------------------------------------------------------------------------

test("prettifyMinify CSS: prettify with 2, 4, and tab indentation", () => {
  const raw = ".btn{color:red;padding:8px 16px;}";
  const two = prettifyMinify(raw, "css", "prettify", "2").output;
  assert.ok(two.includes("\n  color: red;"));
  const four = prettifyMinify(raw, "css", "prettify", "4").output;
  assert.ok(four.includes("\n    color: red;"));
  const tab = prettifyMinify(raw, "css", "prettify", "tab").output;
  assert.ok(tab.includes("\n\tcolor: red;"));
});

test("prettifyMinify CSS: minify strips comments, preserves quotes, calc(), and media queries", () => {
  const css = `
    /* Leading comment */
    .card {
      content: "/* not a comment */   keep spaces";
      font-family: 'Open Sans', sans-serif;
      width: calc(100% - 20px);
      height: calc(50vh + 10px);
      margin: 10px /* mid */ 20px;
      color: #333;
    }
    @media screen and (min-width: 768px) {
      .card, .panel {
        padding: 1rem 2rem;
      }
    }
  `;
  const min = prettifyMinify(css, "css", "minify", "2").output;
  assert.equal(
    min,
    `.card{content:"/* not a comment */   keep spaces";font-family:'Open Sans',sans-serif;width:calc(100% - 20px);height:calc(50vh + 10px);margin:10px 20px;color:#333;}@media screen and (min-width:768px){.card,.panel{padding:1rem 2rem;}}`,
  );
  assert.ok(min.includes("and (min-width:768px)"));
  assert.ok(min.includes("calc(100% - 20px)"));
  assert.ok(!min.includes("Leading comment"));
});

// ---------------------------------------------------------------------------
// XML prettify & minify
// ---------------------------------------------------------------------------

test("prettifyMinify XML: prettify handles declaration, DOCTYPE, comments, CDATA, self-closing, inline, nested", () => {
  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<!DOCTYPE note [<!ELEMENT note (to,body)>]>` +
    `<!-- header --><note><to>Alice</to><empty/><link href="https://example.com/"/><meta attr="a > b"/><body><![CDATA[<raw>  keep  </raw>]]></body></note>`;
  const pretty2 = prettifyMinify(xml, "xml", "prettify", "2").output;
  assert.equal(
    pretty2,
    [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<!DOCTYPE note [<!ELEMENT note (to,body)>]>`,
      `<!-- header -->`,
      `<note>`,
      `  <to>Alice</to>`,
      `  <empty/>`,
      `  <link href="https://example.com/"/>`,
      `  <meta attr="a > b"/>`,
      `  <body>`,
      `    <![CDATA[<raw>  keep  </raw>]]>`,
      `  </body>`,
      `</note>`,
    ].join("\n"),
  );

  const tab = prettifyMinify("<root><child>hi</child></root>", "xml", "prettify", "tab").output;
  assert.equal(tab, "<root>\n\t<child>hi</child>\n</root>");

  const viaCmd = run(prettifyMinifyCommand, "<a ><b/></a>", { language: "xml", mode: "minify", indent: "2" });
  assert.equal(viaCmd.output, "<a><b/></a>");
});

test("prettifyMinify XML: minify strips comments, collapses inter-tag whitespace, preserves CDATA and text", () => {
  const xml = `
    <?xml version="1.0" encoding="UTF-8"?>
    <!-- remove me -->
    <root   attr="  keep  ">
      <greeting>Hello   World</greeting>
      <raw><![CDATA[  <a>  kept  </a>  ]]></raw>
      <empty />
    </root>
  `;
  const min = prettifyMinify(xml, "xml", "minify", "2").output;
  assert.equal(
    min,
    `<?xml version="1.0" encoding="UTF-8"?><root attr="  keep  "><greeting>Hello   World</greeting><raw><![CDATA[  <a>  kept  </a>  ]]></raw><empty/></root>`,
  );
  assert.ok(!min.includes("remove me"));
});

// ---------------------------------------------------------------------------
// Cron humanizer
// ---------------------------------------------------------------------------

test("humanizeCron: macros", () => {
  assert.equal(humanizeCron("@hourly"), "Every hour at minute 0");
  assert.equal(humanizeCron("@daily"), "Every day at 00:00");
  assert.equal(humanizeCron("@midnight"), "Every day at 00:00");
  assert.equal(humanizeCron("@weekly"), "Every week at 00:00 on Sunday");
  assert.equal(humanizeCron("@monthly"), "Every month at 00:00 on day 1");
  assert.equal(humanizeCron("@yearly"), "Every year at 00:00 on January 1");
  assert.equal(humanizeCron("@annually"), "Every year at 00:00 on January 1");
  assert.equal(humanizeCron("@DAILY"), "Every day at 00:00");
});

test("humanizeCron: standard 5-field expressions, aliases, lists, steps, Sunday 0/7", () => {
  assert.equal(
    humanizeCron("*/15 9-17 * * 1-5"),
    "Every 15 minutes, between 09:00 and 17:59, on Monday through Friday",
  );
  assert.equal(humanizeCron("0 0 * * *"), "At 00:00 every day");
  assert.equal(humanizeCron("30 8 * * MON"), "At 08:30, on Monday");
  assert.equal(humanizeCron("0 12 1 JAN *"), "At 12:00, on day 1 of the month in January");
  assert.equal(humanizeCron("0 9 * * 0"), "At 09:00, on Sunday");
  assert.equal(humanizeCron("0 9 * * 7"), "At 09:00, on Sunday");
  assert.equal(humanizeCron("0 9 * * 5-7"), "At 09:00, on Friday through Sunday");
  assert.equal(humanizeCron("0 0 1,15 * *"), "At 00:00, on day 1 and 15 of the month");
  assert.equal(humanizeCron("0-30/15 * * * *"), "Every 15 minutes from 0 through 30");
  assert.equal(humanizeCron("0 12 * * *"), "At 12:00 every day");
  assert.equal(humanizeCron("0 10 * * mon,wed,fri"), "At 10:00, on Monday, Wednesday, and Friday");
});

test("humanizeCron: invalid expressions return null", () => {
  assert.equal(humanizeCron(""), null);
  assert.equal(humanizeCron("@bogus"), null);
  assert.equal(humanizeCron("* * * *"), null);
  assert.equal(humanizeCron("* * * * * *"), null);
  assert.equal(humanizeCron("60 * * * *"), null);
  assert.equal(humanizeCron("0 24 * * *"), null);
  assert.equal(humanizeCron("0 0 0 * *"), null);
  assert.equal(humanizeCron("0 0 32 * *"), null);
  assert.equal(humanizeCron("0 0 * 13 *"), null);
  assert.equal(humanizeCron("0 0 * * 8"), null);
  assert.equal(humanizeCron("*/0 * * * *"), null);
  assert.equal(humanizeCron("5-1 * * * *"), null);
  assert.equal(humanizeCron("1,,2 * * * *"), null);
  assert.equal(humanizeCron("0 0 * FOO *"), null);
});

test("humanizeText: cron mode and auto-detection", () => {
  const cronRes = humanizeText("*/15 9-17 * * 1-5\nbad cron\n@daily", "cron");
  assert.equal(
    cronRes.output,
    "Every 15 minutes, between 09:00 and 17:59, on Monday through Friday\nbad cron\nEvery day at 00:00",
  );
  assert.equal(cronRes.message, "Humanized 2 lines");
  assert.ok(cronRes.warning);

  const autoRes = humanizeText("@daily\n0 0 * * *\n1024 bytes\n42", "auto");
  assert.equal(autoRes.output, "Every day at 00:00\nAt 00:00 every day\n1 KiB\nforty-two");
  assert.equal(autoRes.message, "Humanized 4 lines");
  assert.equal(autoRes.warning, undefined);
});

// ---------------------------------------------------------------------------
// Phase 5: detectCodeLanguage + auto-detect + findReplace scope
// ---------------------------------------------------------------------------

test("detectCodeLanguage detects JSON, XML, HTML, SQL, CSS, JS, and returns null for unknown", () => {
  assert.equal(detectCodeLanguage('{"a": 1, "b": [2, 3]}'), "json");
  assert.equal(detectCodeLanguage('[1, 2, 3]'), "json");
  assert.equal(detectCodeLanguage('<?xml version="1.0"?><root><item/></root>'), "xml");
  assert.equal(detectCodeLanguage("<note><to>Alice</to></note>"), "xml");
  assert.equal(detectCodeLanguage("<!DOCTYPE html><html><body><div>hi</div></body></html>"), "html");
  assert.equal(detectCodeLanguage('<div class="card">hello</div>'), "html");
  assert.equal(detectCodeLanguage("SELECT id, name FROM users WHERE active = 1;"), "sql");
  assert.equal(detectCodeLanguage("-- comment\nINSERT INTO logs VALUES (1, 'ok');"), "sql");
  assert.equal(detectCodeLanguage(".btn { color: red; padding: 8px; }"), "css");
  assert.equal(detectCodeLanguage("@media (min-width: 768px) { .a { display: flex; } }"), "css");
  assert.equal(detectCodeLanguage("const greet = (name) => `hi ${name}`;"), "javascript");
  assert.equal(detectCodeLanguage("function add(a, b) { return a + b; }"), "javascript");
  assert.equal(detectCodeLanguage(""), null);
  assert.equal(detectCodeLanguage("just plain text without code"), null);
});

test("prettifyMinify supports auto-detection while manual selection overrides", () => {
  const autoJson = prettifyMinify('{"a":1,"b":2}', "auto", "prettify", "2");
  assert.equal(autoJson.output, '{\n  "a": 1,\n  "b": 2\n}');
  assert.equal(autoJson.message, "Detected language: json");

  const viaCmdAuto = run(prettifyMinifyCommand, "<a ><b/></a>", {
    language: "json",
    mode: "minify",
    indent: "2",
    autoDetect: "yes",
  });
  assert.equal(viaCmdAuto.output, "<a><b/></a>");
  assert.equal(viaCmdAuto.message, "Detected language: xml");

  // Manual selection overrides auto-detection
  const viaCmdManual = run(prettifyMinifyCommand, '{"a":1}', {
    language: "javascript",
    mode: "prettify",
    indent: "2",
    autoDetect: "no",
  });
  assert.equal(viaCmdManual.message, undefined);

  assert.throws(() => prettifyMinify("plain prose here", "auto", "prettify", "2"), /auto-detect/i);
});

test("prettifyMinify auto-detects JSON via the same lossless path and rejects JSONC", () => {
  const input = '{"2":9007199254740993,"1":3.00,"exp":1e400,"status":"draft","st\\u0061tus":"ready"}';
  const autoPretty = prettifyMinify(input, "auto", "prettify", "2");
  const manualPretty = prettifyMinify(input, "json", "prettify", "2");
  assert.equal(autoPretty.message, "Detected language: json");
  assert.equal(autoPretty.output, manualPretty.output);
  assert.equal(autoPretty.requiresManualConfirmation, true);
  assert.deepEqual(autoPretty.duplicateKeys, manualPretty.duplicateKeys);
  assert.equal(autoPretty.warning, manualPretty.warning);
  assert.equal(autoPretty.confirmationReason, manualPretty.confirmationReason);
  assert.ok(!autoPretty.output.includes("Duplicate"));

  const autoMin = prettifyMinify(autoPretty.output, "auto", "minify", "2");
  const manualMin = prettifyMinify(autoPretty.output, "json", "minify", "2");
  assert.equal(autoMin.output, manualMin.output);
  assert.equal(autoMin.output, input);
  assert.equal(autoMin.requiresManualConfirmation, true);

  // JSONC comments and trailing commas must not be detected or accepted as JSON
  assert.notEqual(detectCodeLanguage('{"a": 1, /* comment */ "b": 2}'), "json");
  assert.notEqual(detectCodeLanguage('{"a": 1,}'), "json");
  assert.notEqual(detectCodeLanguage('// comment\n{"a": 1}'), "json");
});

test("findAndReplace supports scope: all, firstInText, firstPerLine", () => {
  const all = findAndReplace("aa\naa", "a", "b", "literal", "all");
  assert.equal(all.output, "bb\nbb");
  assert.equal(all.message, "Replaced 4 matches");

  const firstText = findAndReplace("aa\naa", "a", "b", "literal", "firstInText");
  assert.equal(firstText.output, "ba\naa");
  assert.equal(firstText.message, "Replaced 1 match");

  const firstLine = findAndReplace("aa\naa", "a", "b", "literal", "firstPerLine");
  assert.equal(firstLine.output, "ba\nba");
  assert.equal(firstLine.message, "Replaced 2 matches");

  // Preserves CRLF in firstPerLine
  const crlf = findAndReplace("aa\r\ncc\r\naa", "a", "b", "literal", "firstPerLine");
  assert.equal(crlf.output, "ba\r\ncc\r\nba");
  assert.equal(crlf.message, "Replaced 2 matches");

  // Regex captures work with firstPerLine
  const regexLine = findAndReplace("x=1 x=2\nx=3 x=4", "x=(\\d)", "[$1]", "regex", "firstPerLine");
  assert.equal(regexLine.output, "[1] x=2\n[3] x=4");
  assert.equal(regexLine.message, "Replaced 2 matches");

  // Via command definition (inline: false param)
  const scopeParam = findReplaceCommand.parameters.find((p) => p.name === "scope");
  assert.equal(scopeParam.inline, false);
  const viaCmd = run(findReplaceCommand, "aa\naa", { find: "a", replace: "b", mode: "literal", scope: "firstPerLine" });
  assert.equal(viaCmd.output, "ba\nba");
});
