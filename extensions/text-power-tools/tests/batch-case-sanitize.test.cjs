const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { runDefinition } = require("../src/lib/execute.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const { changeCaseCommand } = require("../src/lib/registry/case/changeCase.ts");
const {
  slugifyCommand,
  resolveSlugifyAlphabet,
  shouldOfferUnicodeSlugFallback,
} = require("../src/lib/registry/case/slugify.ts");
const { separateWordsCommand } = require("../src/lib/registry/case/separateWords.ts");
const { repeatTextCommand } = require("../src/lib/registry/case/repeatText.ts");
const { trimLinesCommand } = require("../src/lib/registry/sanitize/trimLines.ts");
const { cleanWhitespaceCommand } = require("../src/lib/registry/sanitize/cleanWhitespace.ts");
const { sanitizeTextCommand } = require("../src/lib/registry/sanitize/sanitizeText.ts");
const { truncateLinesCommand } = require("../src/lib/registry/sanitize/truncateLines.ts");
const { redactObfuscateCommand } = require("../src/lib/registry/sanitize/redactObfuscate.ts");
const { findReplaceCommand } = require("../src/lib/registry/sanitize/findReplace.ts");
const { multiFindReplaceCommand } = require("../src/lib/registry/advanced.ts");

function run(cmd, input, params = {}) {
  return runDefinition(cmd, { input, clipboard: "", params, settings: DEFAULT_SETTINGS });
}

describe("A11: Change Case preserveAcronyms & acronyms dictionary", () => {
  it("marks new parameters inline: false with safe defaults", () => {
    const preserve = changeCaseCommand.parameters.find((p) => p.name === "preserveAcronyms");
    const dict = changeCaseCommand.parameters.find((p) => p.name === "acronyms");
    assert.equal(preserve.inline, false);
    assert.equal(preserve.defaultValue, "no");
    assert.equal(dict.inline, false);
  });

  it("preserves default and custom acronyms across case styles without changing default behavior", () => {
    assert.equal(run(changeCaseCommand, "api client", { caseType: "pascalCase" }).output, "ApiClient");
    assert.equal(
      run(changeCaseCommand, "api client", { caseType: "pascalCase", preserveAcronyms: "yes" }).output,
      "APIClient",
    );
    assert.equal(
      run(changeCaseCommand, "get api url json", { caseType: "camelCase", preserveAcronyms: "yes" }).output,
      "getAPIURLJSON",
    );
    assert.equal(
      run(changeCaseCommand, "oauth2 client id", {
        caseType: "pascalCase",
        preserveAcronyms: "yes",
        acronyms: "OAuth2, ID",
      }).output,
      "OAuth2ClientID",
    );
    assert.equal(
      run(changeCaseCommand, "api_json_id", { caseType: "pascalSnakeCase", preserveAcronyms: "yes" }).output,
      "API_JSON_ID",
    );
    assert.equal(
      run(changeCaseCommand, "use api url", { caseType: "sentenceCase", preserveAcronyms: "yes" }).output,
      "Use API URL",
    );
    assert.equal(
      run(changeCaseCommand, "rapid capital", { caseType: "pascalCase", preserveAcronyms: "yes" }).output,
      "RapidCapital",
    );
  });
});

describe("A13: Slugify maxLength & Unicode preference helpers", () => {
  it("marks maxLength inline: false with default 0 and validates non-negative integer", () => {
    const param = slugifyCommand.parameters.find((p) => p.name === "maxLength");
    assert.equal(param.inline, false);
    assert.equal(param.defaultValue, "0");
    assert.throws(() => run(slugifyCommand, "hello world", { maxLength: "-1" }), /non-negative/i);
    assert.throws(() => run(slugifyCommand, "hello world", { maxLength: "2.5" }), /valid integer/i);
  });

  it("truncates cleanly at word/separator boundary with no trailing separator", () => {
    assert.equal(run(slugifyCommand, "hello world foo bar", { maxLength: "12" }).output, "hello-world");
    assert.equal(run(slugifyCommand, "hello world foo bar", { maxLength: "11" }).output, "hello-world");
    assert.equal(run(slugifyCommand, "hello world foo bar", { maxLength: "14" }).output, "hello-world");
    assert.equal(
      run(slugifyCommand, "کتاب فارسی خیلی بلند", { alphabet: "unicode", maxLength: "11" }).output,
      "کتاب-فارسی",
    );
    assert.equal(run(slugifyCommand, "superlongsingleword", { maxLength: "6" }).output, "superl");
  });

  it("exposes alphabet preference helpers for fallback logic", () => {
    assert.equal(resolveSlugifyAlphabet("unicode"), "unicode");
    assert.equal(resolveSlugifyAlphabet("ascii"), "ascii");
    assert.equal(resolveSlugifyAlphabet(undefined), "ascii");
    assert.equal(shouldOfferUnicodeSlugFallback("ascii", "", "کتاب فارسی"), true);
    assert.equal(shouldOfferUnicodeSlugFallback("unicode", "", "کتاب فارسی"), false);
    assert.equal(shouldOfferUnicodeSlugFallback("ascii", "hello", "hello"), false);
    assert.equal(shouldOfferUnicodeSlugFallback("ascii", "", "   "), false);
  });
});

describe("A14: Separate Words compoundWords dictionary", () => {
  it("keeps compound tokens intact and compatible with digit splitting", () => {
    const param = separateWordsCommand.parameters.find((p) => p.name === "compoundWords");
    assert.equal(param.inline, false);

    assert.equal(
      run(separateWordsCommand, "OAuth2Client", { compoundWords: "OAuth2,GraphQL" }).output,
      "OAuth2 Client",
    );
    assert.equal(
      run(separateWordsCommand, "getGraphQLData", { compoundWords: "OAuth2, GraphQL" }).output,
      "get GraphQL Data",
    );
    assert.equal(
      run(separateWordsCommand, "OAuth2Item2", { digits: "split", compoundWords: "OAuth2" }).output,
      "OAuth2 Item 2",
    );
    assert.equal(
      run(separateWordsCommand, "oauth2_client", { compoundWords: "OAuth2" }).output,
      "OAuth2 client",
    );
  });
});

describe("A16: Repeat Text repeatEachLine", () => {
  it("repeats each line individually preserving EOL and trailing newline", () => {
    const param = repeatTextCommand.parameters.find((p) => p.name === "repeatEachLine");
    assert.equal(param.inline, false);
    assert.equal(param.defaultValue, "no");

    assert.equal(run(repeatTextCommand, "A\nB", { repeatCount: "2", repeatEachLine: "yes" }).output, "A\nA\nB\nB");
    assert.equal(
      run(repeatTextCommand, "A\r\nB\r\n", { repeatCount: "2", repeatEachLine: "yes" }).output,
      "A\r\nA\r\nB\r\nB\r\n",
    );
    assert.equal(
      run(repeatTextCommand, "A\nB", { repeatCount: "3", separator: "-", repeatEachLine: "yes" }).output,
      "A-A-A\nB-B-B",
    );
    assert.equal(run(repeatTextCommand, "A\nB", { repeatCount: "2" }).output, "A\nBA\nB");
  });
});

describe("A18: Trim Lines maxStart & maxEnd", () => {
  it("caps removed leading and trailing characters independently", () => {
    const maxStart = trimLinesCommand.parameters.find((p) => p.name === "maxStart");
    const maxEnd = trimLinesCommand.parameters.find((p) => p.name === "maxEnd");
    assert.equal(maxStart.inline, false);
    assert.equal(maxEnd.inline, false);
    assert.equal(maxStart.defaultValue, "0");
    assert.equal(maxEnd.defaultValue, "0");

    assert.equal(
      run(trimLinesCommand, "    hello    ", { direction: "both", maxStart: "2", maxEnd: "1" }).output,
      "  hello   ",
    );
    assert.equal(
      run(trimLinesCommand, "----hello----", { direction: "both", chars: "-", maxStart: "2", maxEnd: "0" }).output,
      "--hello",
    );
    assert.equal(
      run(trimLinesCommand, "    hi    ", { direction: "start", maxStart: "2", maxEnd: "3" }).output,
      "  hi    ",
    );
    assert.throws(() => run(trimLinesCommand, "  a", { maxStart: "-1" }), /non-negative/i);
    assert.throws(() => run(trimLinesCommand, "a  ", { maxEnd: "1.5" }), /valid integer/i);
  });
});

describe("A19: Clean Whitespace preserveMarkdown", () => {
  it("preserves fenced code blocks (``` and ~~~) verbatim and keeps 2-space hard line breaks", () => {
    const param = cleanWhitespaceCommand.parameters.find((p) => p.name === "preserveMarkdown");
    assert.equal(param.inline, false);
    assert.equal(param.defaultValue, "no");

    const md = [
      "hello    world  ",
      "next   line",
      "",
      "",
      "```js",
      "  const   x = 1;",
      "",
      "",
      "  return  x;",
      "```",
      "",
      "~~~txt",
      "  keep   me",
      "~~~",
    ].join("\n");

    const collapsed = run(cleanWhitespaceCommand, md, { mode: "collapseSpaces", preserveMarkdown: "yes" }).output;
    assert.ok(collapsed.includes("hello world  \nnext line"));
    assert.ok(collapsed.includes("```js\n  const   x = 1;\n\n\n  return  x;\n```"));
    assert.ok(collapsed.includes("~~~txt\n  keep   me\n~~~"));

    const blanks = run(cleanWhitespaceCommand, md, {
      mode: "removeEmptySurplus",
      maxBlankLines: "1",
      preserveMarkdown: "yes",
    }).output;
    assert.ok(blanks.includes("```js\n  const   x = 1;\n\n\n  return  x;\n```"));
    assert.ok(!blanks.includes("next   line\n\n\n```js"));
  });
});

describe("A20: Sanitize Text selective invisible character controls", () => {
  it("removes ZWSP/BOM selectively while preserving Persian ZWNJ and emoji ZWJ by default", () => {
    for (const [name, def] of [
      ["removeZwsp", "no"],
      ["removeBom", "no"],
      ["preserveZwnj", "yes"],
      ["preserveEmojiZwj", "yes"],
    ]) {
      const p = sanitizeTextCommand.parameters.find((x) => x.name === name);
      assert.equal(p.inline, false);
      assert.equal(p.defaultValue, def);
    }

    const input = "\uFEFFمی\u200Cروم\u200B 👨‍👩‍👧‍👦";
    assert.equal(
      run(sanitizeTextCommand, input, {
        mode: "invisible",
        removeZwsp: "yes",
        removeBom: "yes",
        preserveZwnj: "yes",
        preserveEmojiZwj: "yes",
      }).output,
      "می\u200Cروم 👨‍👩‍👧‍👦",
    );
    assert.equal(
      run(sanitizeTextCommand, input, {
        mode: "invisible",
        removeZwsp: "no",
        removeBom: "no",
        preserveZwnj: "no",
        preserveEmojiZwj: "no",
      }).output,
      "\uFEFFمیروم\u200B 👨👩👧👦",
    );
  });
});

describe("A22: Truncate Lines lengthUnit (UTF-8 bytes)", () => {
  it("respects UTF-8 byte budget including ellipsis without splitting graphemes or emoji", () => {
    const param = truncateLinesCommand.parameters.find((p) => p.name === "lengthUnit");
    assert.equal(param.inline, false);
    assert.equal(param.defaultValue, "chars");

    const family = "👨‍👩‍👧‍👦"; // 25 UTF-8 bytes
    const line = `a${family}b`; // 27 bytes
    const out1 = run(truncateLinesCommand, line, {
      maxLength: "10",
      ellipsis: "...",
      lengthUnit: "bytes",
    }).output;
    assert.ok(Buffer.byteLength(out1, "utf8") <= 10);
    assert.equal(out1, "a...");

    const persian = "سلام دنیا"; // 4*2 + 1 + 4*2 = 17 bytes
    const outFa = run(truncateLinesCommand, persian, {
      maxLength: "11",
      ellipsis: "...", // 3 bytes -> 8 bytes budget for Persian = 4 chars
      lengthUnit: "bytes",
    }).output;
    assert.ok(Buffer.byteLength(outFa, "utf8") <= 11);
    assert.equal(outFa, "سلام...");

    const outMid = run(truncateLinesCommand, "abcdefghij", {
      maxLength: "7",
      position: "middle",
      ellipsis: "...",
      lengthUnit: "bytes",
    }).output;
    assert.ok(Buffer.byteLength(outMid, "utf8") <= 7);
    assert.equal(outMid, "ab...ij");
  });
});

describe("A23: Redact / Obfuscate redactFieldNames", () => {
  it("redacts only matching field values in JSON, YAML, and KV while preserving structure", () => {
    const param = redactObfuscateCommand.parameters.find((p) => p.name === "redactFieldNames");
    assert.equal(param.inline, false);

    const jsonInput = '{\n  "user": "alice",\n  "email": "alice@example.com",\n  "id": 9007199254740993,\n  "nested": {"token": "tok_secret"}\n}';
    const jsonOut = run(redactObfuscateCommand, jsonInput, {
      mode: "redactFields",
      redactFieldNames: "email, token",
      replacement: "[MASK]",
    }).output;
    assert.equal(
      jsonOut,
      '{\n  "user": "alice",\n  "email": "[MASK]",\n  "id": 9007199254740993,\n  "nested": {"token": "[MASK]"}\n}',
    );

    const yamlInput = 'user: alice\nemail: "a@b.co" # work\ntoken: secret123\n';
    const yamlOut = run(redactObfuscateCommand, yamlInput, {
      mode: "redactFields",
      redactFieldNames: "email, token",
    }).output;
    assert.equal(yamlOut, 'user: alice\nemail: "[REDACTED]" # work\ntoken: [REDACTED]\n');

    const kvInput = "user=alice email=a@b.co token='xyz' env=prod";
    const kvOut = run(redactObfuscateCommand, kvInput, {
      mode: "redactFields",
      redactFieldNames: "email,token",
    }).output;
    assert.equal(kvOut, "user=alice email=[REDACTED] token='[REDACTED]' env=prod");
  });
});

describe("A24: Find & Replace wholeWord (Unicode & Persian/ZWNJ-aware)", () => {
  it("matches standalone Persian and Latin words without touching substrings or ZWNJ compounds", () => {
    const param = findReplaceCommand.parameters.find((p) => p.name === "wholeWord");
    assert.equal(param.inline, false);
    assert.equal(param.defaultValue, "no");

    const fa = "کار در کارگاه و کار\u200Cها و بیکار است. کار!";
    assert.equal(
      run(findReplaceCommand, fa, { find: "کار", replace: "شغل", mode: "literal", wholeWord: "yes" }).output,
      "شغل در کارگاه و کار\u200Cها و بیکار است. شغل!",
    );

    const en = "cat scatter category (cat) cat_1";
    assert.equal(
      run(findReplaceCommand, en, { find: "cat", replace: "dog", mode: "literal", wholeWord: "yes" }).output,
      "dog scatter category (dog) cat_1",
    );

    const regexRes = run(findReplaceCommand, "foo foobar bar_foo foo!", {
      find: "foo",
      replace: "BAZ",
      mode: "regex",
      wholeWord: "yes",
    });
    assert.equal(regexRes.output, "BAZ foobar bar_foo BAZ!");
  });
});

describe("A83: Multi-Step Find & Replace per-rule match vs changed report", () => {
  it("reports match count, actual changed count, and flags no-op rules without altering output", () => {
    const res = run(multiFindReplaceCommand, "foo bar foo", {
      rules: "foo => baz\nmissing => x\nbaz => baz\n",
      mode: "literal",
    });
    assert.equal(res.output, "baz bar baz");
    assert.ok(res.report);
    assert.match(res.report, /Rule 1.*2 matches, 2 changed/);
    assert.match(res.report, /Rule 2.*0 matches, 0 changed \(no-op\)/);
    assert.match(res.report, /Rule 3.*2 matches, 0 changed \(no-op\)/);

    const regexNoop = run(multiFindReplaceCommand, "hello", {
      rules: "(hello) => $1",
      mode: "regex",
    });
    assert.equal(regexNoop.output, "hello");
    assert.match(regexNoop.report, /1 match, 0 changed \(no-op\)/);
  });
});
