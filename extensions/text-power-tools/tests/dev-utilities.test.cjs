const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");

const { inspectText } = require("../src/lib/transforms/inspectText.ts");
const { convertLinesToList } = require("../src/lib/transforms/linesToList.ts");
const { parseAndTransformUrl } = require("../src/lib/transforms/parseUrl.ts");
const { applyRegexReplacement, evaluateRegex } = require("../src/lib/transforms/regexTest.ts");

describe("inspectText", () => {
  it("detects invisible characters, smart quotes, CRLF/LF, and homoglyphs in summary mode", () => {
    const sample = "Hello\u200bworld\u00a0“hi”\r\nаdmin"; // includes ZWSP, NBSP, smart quotes, CRLF, Cyrillic 'а'
    const res = inspectText(sample, "summary");
    assert.match(res.output, /Zero-Width Space/);
    assert.match(res.output, /Non-Breaking Space/);
    assert.match(res.output, /Smart Quote/);
    assert.match(res.output, /CRLF/);
    assert.match(res.output, /Homoglyph/);
  });

  it("renders code points table with UTF-8 hex bytes", () => {
    const res = inspectText("A\u200bé", "codePoints");
    assert.match(res.output, /U\+0041\t41/);
    assert.match(res.output, /\[ZWSP\]\tU\+200B\tE2 80 8B/);
    assert.match(res.output, /U\+00E9\tC3 A9/);
    assert.equal(inspectText("", "codePoints").output, "");
  });

  it("reveals hidden characters inline in escapeInvisibles mode", () => {
    const res = inspectText("a\u200bb\u00a0c\td\r\ne", "escapeInvisibles");
    assert.equal(res.output, "a[ZWSP]b[NBSP]c[TAB]d[CR][LF]\ne");
  });

  it("reports suspicious positions with context and explicit homoglyph labels", () => {
    const { suspiciousLocations } = require("../src/lib/transforms/inspectText.ts");
    const input = "line one\na\u200bb\r\n\u0430dmin here";
    const hits = suspiciousLocations(input);
    const zwsp = hits.find((hit) => hit.location === "2:2");
    assert.ok(zwsp);
    assert.match(zwsp.label, /Zero-Width Space/);
    assert.ok(zwsp.context.includes("a") && zwsp.context.includes("b"));
    assert.ok(zwsp.context.includes("⟦\u200b⟧"));
    const homoglyph = hits.find((hit) => hit.location === "3:1");
    assert.ok(homoglyph);
    assert.match(homoglyph.label, /Homoglyph \(Latin a\)/);
    assert.doesNotMatch(homoglyph.label, /Suspicious character/);
    assert.ok(homoglyph.context.includes("dmin"));
  });
});

describe("regexTest", () => {
  it("evaluates matches with line/column, numbered and named groups, and guards zero-length loops", () => {
    const res = evaluateRegex("user=alice id=42\nuser=bob id=99", "user=(?<name>\\w+) id=(\\d+)", "gm");
    assert.equal(res.error, undefined);
    assert.equal(res.matches.length, 2);
    assert.equal(res.matches[0].line, 1);
    assert.equal(res.matches[0].column, 1);
    assert.equal(res.matches[0].groups[0], "alice");
    assert.equal(res.matches[0].groups[1], "42");
    assert.equal(res.matches[0].namedGroups.name, "alice");
    assert.equal(res.matches[1].line, 2);

    const zero = evaluateRegex("ab", "", "g");
    assert.equal(zero.matches.length, 0);

    const zeroMatch = evaluateRegex("ab", "(?=.)", "g");
    assert.equal(zeroMatch.matches.length, 2);

    const bad = evaluateRegex("abc", "[unclosed", "g");
    assert.ok(bad.error);
  });

  it("applies regex replacements with captures and escapes", () => {
    const res = applyRegexReplacement("id=1 id=2", "id=(\\d+)", "g", "ID:$1\\n");
    assert.equal(res.count, 2);
    assert.equal(res.output, "ID:1\n ID:2\n");
    assert.throws(() => applyRegexReplacement("a", "[bad", "g", "x"), /invalid regular expression/i);
  });

  it("advances zero-length matches by full code point under u/v flags and by UTF-16 unit without u", () => {
    const emoji = "😀x";
    const unicodeMatches = evaluateRegex(emoji, "(?=.)", "gu");
    assert.equal(unicodeMatches.error, undefined);
    assert.deepEqual(
      unicodeMatches.matches.map((m) => m.start),
      [0, 2],
    );
    assert.equal(unicodeMatches.matches[0].line, 1);
    assert.equal(unicodeMatches.matches[0].column, 1);
    assert.equal(unicodeMatches.matches[1].column, 3);

    const unicodeSetsMatches = evaluateRegex(emoji, "(?=.)", "gv");
    assert.equal(unicodeSetsMatches.error, undefined);
    assert.deepEqual(
      unicodeSetsMatches.matches.map((m) => m.start),
      [0, 2],
    );

    const utf16Matches = evaluateRegex(emoji, "(?=.)", "g");
    assert.equal(utf16Matches.error, undefined);
    assert.deepEqual(
      utf16Matches.matches.map((m) => m.start),
      [0, 1, 2],
    );

    const endAnchor = evaluateRegex(emoji, "$", "gu");
    assert.equal(endAnchor.matches.length, 1);
    assert.equal(endAnchor.matches[0].start, emoji.length);

    const endAnchorEmpty = evaluateRegex("", "$", "gu");
    assert.equal(endAnchorEmpty.matches.length, 1);
    assert.equal(endAnchorEmpty.matches[0].start, 0);

    const emptyLookahead = evaluateRegex("", "(?=.)", "gu");
    assert.equal(emptyLookahead.matches.length, 0);

    const capped = evaluateRegex("😀a😀b😀c", "(?=.)", "gu", 2);
    assert.equal(capped.truncated, true);
    assert.deepEqual(
      capped.matches.map((m) => m.start),
      [0, 2],
    );

    const nonGlobal = evaluateRegex(emoji, "(?=.)", "u");
    assert.equal(nonGlobal.matches.length, 1);
    assert.equal(nonGlobal.matches[0].start, 0);
  });

  it("replaces zero-length matches near emoji in a bounded child process", () => {
    const hookPath = path.resolve(__dirname, "ts-hook.cjs");
    const modulePath = path.resolve(__dirname, "../src/lib/transforms/regexTest.ts");
    const script = [
      `const assert = require("node:assert/strict");`,
      `const { applyRegexReplacement } = require(${JSON.stringify(modulePath)});`,
      `const uni = applyRegexReplacement("😀x", "(?=.)", "gu", "-");`,
      `assert.deepEqual(uni, { output: "-😀-x", count: 2 });`,
      `const end = applyRegexReplacement("😀x", "$", "gu", "-");`,
      `assert.deepEqual(end, { output: "😀x-", count: 1 });`,
      `const empty = applyRegexReplacement("", "(?=.)", "gu", "-");`,
      `assert.deepEqual(empty, { output: "", count: 0 });`,
      `const emptyEnd = applyRegexReplacement("", "$", "gu", "-");`,
      `assert.deepEqual(emptyEnd, { output: "-", count: 1 });`,
      `const single = applyRegexReplacement("😀x", "(?=.)", "u", "-");`,
      `assert.deepEqual(single, { output: "-😀x", count: 1 });`,
      `const uniSets = applyRegexReplacement("😀x", "(?=.)", "gv", "-");`,
      `assert.deepEqual(uniSets, { output: "-😀-x", count: 2 });`,
      `const utf16 = applyRegexReplacement("😀x", "(?=.)", "g", "-");`,
      `assert.equal(utf16.count, 3);`,
    ].join("\n");

    execFileSync(process.execPath, ["--require", hookPath, "-e", script], {
      timeout: 5000,
      stdio: "pipe",
    });
  });
});

describe("parseAndTransformUrl", () => {
  it("parses full URLs and query strings to JSON (preserving repeated params)", () => {
    const full = parseAndTransformUrl(
      "https://example.com:8080/api/v1/users?tag=a&tag=b&q=hi#top",
      "toJson",
    );
    const obj = JSON.parse(full.output);
    assert.equal(obj.protocol, "https:");
    assert.equal(obj.hostname, "example.com");
    assert.equal(obj.port, "8080");
    assert.deepEqual(obj.pathSegments, ["api", "v1", "users"]);
    assert.deepEqual(obj.query, { tag: ["a", "b"], q: "hi" });
    assert.equal(obj.hash, "#top");

    const bare = parseAndTransformUrl("?a=1&b=2&a=3", "queryToJson");
    assert.deepEqual(JSON.parse(bare.output), { a: ["1", "3"], b: "2" });

    const inferred = parseAndTransformUrl("example.com/path?k=v", "toJson");
    assert.equal(JSON.parse(inferred.output).hostname, "example.com");
  });

  it("rebuilds URLs and query strings from JSON", () => {
    const rebuilt = parseAndTransformUrl(
      JSON.stringify({ protocol: "https:", hostname: "example.com", pathname: "/search", query: { q: "hi", tag: ["a", "b"] }, hash: "#top" }),
      "jsonToUrl",
    );
    assert.equal(rebuilt.output, "https://example.com/search?q=hi&tag=a&tag=b#top");

    const qs = parseAndTransformUrl(JSON.stringify({ q: "hello world", page: 2 }), "jsonToUrl");
    assert.equal(qs.output, "q=hello+world&page=2");
  });

  it("strips tracking parameters while keeping real query params and hash", () => {
    const res = parseAndTransformUrl(
      "https://example.com/post?id=42&utm_source=x&utm_campaign=y&fbclid=123&ref=abc#comments",
      "stripTracking",
    );
    assert.equal(res.output, "https://example.com/post?id=42#comments");
    assert.match(res.message ?? "", /removed 4/i);
  });

  it("keeps only allowedParams preserving order and duplicate keys", () => {
    const res = parseAndTransformUrl(
      "https://example.com/?a=1&b=2&a=3#top",
      "keepParams",
      "a",
    );
    assert.equal(res.output, "https://example.com/?a=1&a=3#top");
    assert.match(res.message ?? "", /kept 2/i);

    const multi = parseAndTransformUrl(
      "https://example.com/?z=1&b=2&a=3&z=4",
      "keepParams",
      "a, z",
    );
    assert.equal(multi.output, "https://example.com/?z=1&a=3&z=4");

    const none = parseAndTransformUrl("https://example.com/?a=1&b=2", "keepParams", "");
    assert.equal(none.output, "https://example.com/");

    const queryOnly = parseAndTransformUrl("?a=1&b=2&a=3", "keepParams", "a");
    assert.equal(queryOnly.output, "?a=1&a=3");
    assert.match(queryOnly.message ?? "", /kept 2/i);
    assert.equal(queryOnly.warning, undefined);

    const bareQuery = parseAndTransformUrl("a=1&b=2&a=3", "keepParams", "a");
    assert.equal(bareQuery.output, "a=1&a=3");

    const multilineQuery = parseAndTransformUrl("  ?a=1&b=2&a=3  \n?b=4&a=5", "keepParams", "a");
    assert.equal(multilineQuery.output, "  ?a=1&a=3  \n?a=5");
  });
});

describe("convertLinesToList", () => {
  it("formats all code list and SQL IN modes cleanly", () => {
    assert.equal(convertLinesToList("a\nb'c\n\nd", "sqlSingle").output, "('a', 'b''c', 'd')");
    assert.equal(convertLinesToList('a\nb"c', "sqlDouble").output, '("a", "b""c")');
    assert.equal(convertLinesToList("1\n2\n3", "sqlNumbers").output, "(1, 2, 3)");
    assert.match(convertLinesToList("1\nfoo", "sqlNumbers").warning ?? "", /non-numeric/i);
    assert.equal(convertLinesToList("a\nb", "jsonArray").output, '["a","b"]');
    assert.equal(convertLinesToList("a\nb'c", "jsSingleArray").output, "['a', 'b\\'c']");
    assert.equal(convertLinesToList("a\nb\\c", "pythonList").output, "['a', 'b\\\\c']");
    assert.equal(convertLinesToList("a\nb\nc", "commaList").output, "a, b, c");
    assert.equal(convertLinesToList("a\nb", "markdownBullets").output, "- a\n- b");
    assert.equal(convertLinesToList("a\nb", "markdownChecklist").output, "- [ ] a\n- [ ] b");
    assert.equal(convertLinesToList("a\nb", "markdownNumbered").output, "1. a\n2. b");
    assert.equal(convertLinesToList("   \n\n  ", "jsonArray").output, "");
  });
});
