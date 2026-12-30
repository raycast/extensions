const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { runDefinition } = require("../src/lib/execute.ts");
const { countGraphemes } = require("../src/lib/text.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");

const sanitizeRegistry = require("../src/lib/registry/sanitize.ts");
const extractRegistry = require("../src/lib/registry/extract.ts");
const filterRegistry = require("../src/lib/registry/filter.ts");

const {
  SANITIZE_COMMANDS,
  trimLinesCommand,
  cleanWhitespaceCommand,
  sanitizeTextCommand,
  unicodeNormalizeCommand,
  truncateLinesCommand,
  redactObfuscateCommand,
} = sanitizeRegistry;

const { EXTRACT_COMMANDS, extractInformationCommand, extractPatternsCommand } = extractRegistry;

const {
  FILTER_COMMANDS,
  filterLinesIncludeCommand,
  filterLinesExcludeCommand,
  clearFilterHistoryCommand,
} = filterRegistry;

const {
  trimLines,
  cleanWhitespace,
  sanitizeText,
  unicodeNormalizeLines,
  formatUnicodeNormalizationChanges,
  truncateLines,
  redactObfuscate,
} = require("../src/lib/transforms/sanitize.ts");

const { extractInformation, extractPatterns } = require("../src/lib/transforms/extract.ts");
const { evaluateRegexTestCases } = require("../src/lib/transforms/regexTest.ts");
const { filterLines } = require("../src/lib/transforms/filter.ts");
const {
  filterHistoryEntries,
  filterHistoryByKey,
  getHistoryKeysForScope,
  shouldClearHistoryKey,
} = require("../src/lib/transforms/historyFilter.ts");

function run(cmd, input, params = {}, settings = DEFAULT_SETTINGS) {
  return runDefinition(cmd, { input, clipboard: "", params, settings });
}

describe("registry metadata", () => {
  it("exports all SANITIZE_COMMANDS with explicit cmd-* cliName and category Sanitize", () => {
    assert.equal(SANITIZE_COMMANDS.length, 7);
    const expected = [
      ["trimLinesCommand", "textPowerTools.trimLines", "cmd-trim-lines"],
      ["cleanWhitespaceCommand", "textPowerTools.cleanWhitespace", "cmd-clean-whitespace"],
      ["sanitizeTextCommand", "textPowerTools.sanitizeText", "cmd-sanitize-text"],
      ["unicodeNormalizeCommand", "textPowerTools.unicodeNormalize", "cmd-unicode-normalize"],
      ["truncateLinesCommand", "textPowerTools.truncateLines", "cmd-truncate-lines"],
      ["redactObfuscateCommand", "textPowerTools.redactObfuscate", "cmd-redact-obfuscate"],
      ["findReplaceCommand", "textPowerTools.findReplace", "cmd-find-replace"],
    ];
    for (const [exportName, id, cliName] of expected) {
      const cmd = sanitizeRegistry[exportName];
      assert.ok(cmd, `missing export ${exportName}`);
      assert.equal(cmd.id, id);
      assert.equal(cmd.cliName, cliName);
      assert.equal(cmd.category, "Sanitize");
      assert.ok(SANITIZE_COMMANDS.includes(cmd));
    }
    assert.equal(cleanWhitespaceCommand.lineBased, false);
  });

  it("exports all EXTRACT_COMMANDS with explicit cmd-* cliName, category Extract, and preserved historyKeys", () => {
    assert.equal(EXTRACT_COMMANDS.length, 4);
    assert.equal(extractInformationCommand.id, "textPowerTools.extractInformation");
    assert.equal(extractInformationCommand.cliName, "cmd-extract-information");
    assert.equal(extractInformationCommand.category, "Extract");
    assert.equal(extractInformationCommand.parameters[0].historyKey, "history.extractInfo-filter");
    assert.equal(extractInformationCommand.parameters[1].historyKey, "history.extractInfo-replacement");

    assert.equal(extractPatternsCommand.id, "textPowerTools.extractPatterns");
    assert.equal(extractPatternsCommand.cliName, "cmd-extract-patterns");
    assert.equal(extractPatternsCommand.category, "Extract");

    assert.equal(extractRegistry.regexTesterCommand.id, "textPowerTools.regexTester");
    assert.equal(extractRegistry.regexTesterCommand.cliName, "cmd-regex-tester");
    assert.equal(extractRegistry.regexTesterCommand.category, "Extract");
  });

  it("exports all FILTER_COMMANDS with explicit cmd-* cliName, category Filter, and preserved historyKeys", () => {
    assert.equal(FILTER_COMMANDS.length, 3);
    assert.equal(filterLinesIncludeCommand.id, "textPowerTools.filterLinesInclude");
    assert.equal(filterLinesIncludeCommand.cliName, "cmd-filter-lines-include");
    assert.equal(filterLinesIncludeCommand.category, "Filter");
    assert.equal(filterLinesIncludeCommand.parameters[0].historyKey, "history.filterText-string");

    assert.equal(filterLinesExcludeCommand.id, "textPowerTools.filterLinesExclude");
    assert.equal(filterLinesExcludeCommand.cliName, "cmd-filter-lines-exclude");
    assert.equal(filterLinesExcludeCommand.category, "Filter");
    assert.equal(filterLinesExcludeCommand.parameters[0].historyKey, "history.filterText-string");

    assert.equal(clearFilterHistoryCommand.id, "textPowerTools.clearFilterHistory");
    assert.equal(clearFilterHistoryCommand.cliName, "cmd-clear-filter-history");
    assert.equal(clearFilterHistoryCommand.category, "Filter");
    assert.equal(clearFilterHistoryCommand.kind, "clearHistory");
    assert.deepEqual(
      clearFilterHistoryCommand.parameters.map((p) => [p.name, p.inline, p.defaultValue]),
      [
        ["scope", false, "both"],
        ["olderThanDays", false, "0"],
      ],
    );
    assert.deepEqual(clearFilterHistoryCommand.historyKeys, [
      "history.filterText-string",
      "history.extractInfo-filter",
      "history.extractInfo-replacement",
    ]);
  });
});

describe("trimLines", () => {
  it("trims both, start, and end directions", () => {
    assert.equal(trimLines("  a  \n\tb\t", "both"), "a\nb");
    assert.equal(trimLines("  a  \n\tb\t", "start"), "a  \nb\t");
    assert.equal(trimLines("  a  \n\tb\t", "end"), "  a\n\tb");
    assert.equal(trimLines("", "both"), "");
  });

  it("preserves CRLF and trailing newline via runDefinition", () => {
    const res = run(trimLinesCommand, "  a  \r\n  b  \r\n", { direction: "both" });
    assert.equal(res.output, "a\r\nb\r\n");
  });
});

describe("cleanWhitespace", () => {
  it("handles collapse and removal modes without restoring trailing newlines on newline-removal modes", () => {
    assert.equal(cleanWhitespace("a   \t  b\nc\td", "collapseSpaces"), "a b\nc d");
    assert.equal(cleanWhitespace("a   b\r\nc   d\r\n", "collapseSpaces"), "a b\r\nc d\r\n");
    assert.equal(cleanWhitespace("a  \n  b\r\n\tc\r\n", "collapseAll"), "a b c ");
    assert.equal(cleanWhitespace("a b\r\nc\td\r\n", "removeWhitespace"), "abcd");
    assert.equal(cleanWhitespace("  a  \r\n  b  \r\n", "removeNewLines"), "  a    b  ");
    assert.equal(cleanWhitespace("  a  \r\n  b  \r\n", "trimAndRemoveNewLines"), "ab");
    assert.equal(cleanWhitespace("", "removeNewLines"), "");
  });

  it("handles empty and blank line removal modes and preserves CRLF/trailing newline", () => {
    assert.equal(cleanWhitespace("a\n\n\nb\n", "removeEmptyAll"), "a\nb\n");
    assert.equal(cleanWhitespace("a\n\n\nb\n", "removeEmptySurplus"), "a\n\nb\n");
    assert.equal(cleanWhitespace("a\n   \n\t\nb\n", "removeEmptyAll"), "a\n   \n\t\nb\n");
    assert.equal(cleanWhitespace("a\n   \n\t\nb\n", "removeBlankAll"), "a\nb\n");
    assert.equal(cleanWhitespace("a\r\n   \r\n\t\r\nb\r\n", "removeBlankSurplus"), "a\r\n   \r\nb\r\n");
    assert.equal(cleanWhitespace("a\r\n\r\nb\r\n", "removeEmptyAll"), "a\r\nb\r\n");
    assert.equal(cleanWhitespace("\n\n\n", "removeEmptyAll"), "");
    assert.equal(cleanWhitespace("   \r\n\t\r\n", "removeBlankAll"), "");
    assert.equal(cleanWhitespace("", "removeBlankAll"), "");
  });

  it("runs cleanWhitespaceCommand with lineBased: false", () => {
    assert.equal(run(cleanWhitespaceCommand, "  a \r\n  b \r\n", { mode: "trimAndRemoveNewLines" }).output, "ab");
    assert.equal(run(cleanWhitespaceCommand, "a\r\n\r\n\r\nb\r\n", { mode: "removeEmptySurplus" }).output, "a\r\n\r\nb\r\n");
  });
});

describe("sanitizeText", () => {
  it("strips HTML tags, comments, script/style blocks, and decodes entities safely", () => {
    const html =
      "<!-- comment --><style>body{color:red}</style><script>alert(1)</script><p>Hello <b>world</b> &amp; &lt;friends&gt; &#39;yo&#39;</p>";
    assert.equal(sanitizeText(html, "htmlTags"), "Hello world & <friends> 'yo'");
    assert.equal(sanitizeText('<div data-x="a>b">hi</div>', "htmlTags"), "hi");
    assert.equal(sanitizeText("a < b && c > d", "htmlTags"), "a < b && c > d");
    assert.equal(sanitizeText("", "htmlTags"), "");
  });

  it("strips ANSI escape codes and control characters while preserving tab and newlines", () => {
    const ansi = "\u001b[31mred\u001b[0m";
    const ctrl = "a\u0000b\u0007c\u007f\td\ne\rf";
    assert.equal(sanitizeText(ansi, "ansi"), "red");
    assert.equal(sanitizeText(ctrl, "control"), "abc\td\ne\rf");
    assert.equal(sanitizeText(`${ansi}\u0007!`, "ansiAndControl"), "red!");
  });

  it("removes non-ASCII characters while preserving printable ASCII, tabs, and newlines", () => {
    assert.equal(sanitizeText("Hello 🌍 café سلام\t!\nline\r\n\u0000~", "nonAscii"), "Hello  caf \t!\nline\r\n~");
  });

  it("removes diacritics and transliterates special Latin letters", () => {
    assert.equal(sanitizeText("Café naïve résumé — Łódź, Straße, Æther, cœur, Øslo", "diacritics"), "Cafe naive resume — Lodz, Strasse, AEther, coeur, Oslo");
    assert.equal(run(sanitizeTextCommand, "Crème brûlée", { mode: "diacritics" }).output, "Creme brulee");
  });
});

describe("unicodeNormalize", () => {
  it("normalizes text using NFC, NFD, NFKC, and NFKD", () => {
    const decomposed = "e\u0301";
    const composed = "\u00e9";
    assert.equal(unicodeNormalizeLines(decomposed, "nfc"), composed);
    assert.equal(unicodeNormalizeLines(composed, "nfd"), decomposed);
    assert.equal(unicodeNormalizeLines("ﬁ", "nfkc"), "fi");
    assert.equal(unicodeNormalizeLines("ﬁ\n²", "nfkd"), "fi\n2");
    assert.equal(run(unicodeNormalizeCommand, `${decomposed}\r\n`, { form: "nfc" }).output, `${composed}\r\n`);
  });
});

describe("truncateLines", () => {
  it("truncates end, start, and middle and skips lines already <= maxLength", () => {
    assert.equal(truncateLines("hello world\nhi", 8, "end", "..."), "hello...\nhi");
    assert.equal(truncateLines("hello world", 8, "start", "..."), "...world");
    assert.equal(truncateLines("hello world", 8, "middle", "..."), "hel...ld");
    assert.equal(truncateLines("hello world", 6, "middle", "..."), "he...d");
    assert.equal(truncateLines("hello world", 4, "middle", "..."), "h...");
    assert.equal(truncateLines("hello world", 5, "end", ""), "hello");
    assert.equal(truncateLines("", 5, "end", "..."), "");
  });

  it("slices ellipsis safely when ellipsis length >= maxLength", () => {
    assert.equal(truncateLines("hello world", 3, "end", "..."), "...");
    assert.equal(truncateLines("hello world", 2, "end", "..."), "..");
    assert.equal(truncateLines("hello world", 2, "start", "12345"), "12");
    assert.equal(truncateLines("hello world", 2, "middle", "😀🎉🎊"), "😀🎉");
  });

  it("is grapheme-safe for emoji ZWJ sequences and combining marks", () => {
    const input = "👨‍👩‍👧‍👦🎉🎊✨🔥";
    const out = truncateLines(input, 4, "end", "…");
    assert.equal(out, "👨‍👩‍👧‍👦🎉🎊…");
    assert.equal(countGraphemes(out), 4);

    const combining = "e\u0301e\u0301e\u0301e\u0301e\u0301";
    const outCombining = truncateLines(combining, 4, "end", "…");
    assert.equal(outCombining, "e\u0301e\u0301e\u0301…");
    assert.equal(countGraphemes(outCombining), 4);
  });

  it("rejects invalid maxLength values", () => {
    assert.throws(() => truncateLines("abc", 0, "end"), /positive integer/i);
    assert.throws(() => truncateLines("abc", -5, "end"), /positive integer/i);
    assert.throws(() => truncateLines("abc", 2.5, "end"), /positive integer/i);
    assert.throws(() => run(truncateLinesCommand, "abc", { maxLength: "xyz" }), /valid integer/i);
    assert.throws(() => run(truncateLinesCommand, "abc", { maxLength: "0" }), /positive integer/i);
  });
});

describe("redactObfuscate", () => {
  it("redacts emails, IPv4/IPv6, URLs, and all together without double-redacting", () => {
    const sample =
      "Visit (https://user:pass@192.168.1.1:8080/a), email alice@example.com, IPv4 10.0.0.1, IPv6 2001:db8::1 and ::1.";
    assert.equal(redactObfuscate("a@b.co and c.d+e@sub.example.org.", "redactEmail"), "[REDACTED] and [REDACTED].");
    assert.equal(
      redactObfuscate("v4=192.168.0.1 bad=999.1.1.1 v6=fe80::1 map=::ffff:192.0.2.1", "redactIp"),
      "v4=[REDACTED] bad=999.1.1.1 v6=[REDACTED] map=[REDACTED]",
    );
    assert.equal(
      redactObfuscate("See (https://example.com/a(b)).", "redactUrl"),
      "See ([REDACTED]).",
    );
    assert.equal(
      redactObfuscate(sample, "redactAll"),
      "Visit ([REDACTED]), email [REDACTED], IPv4 [REDACTED], IPv6 [REDACTED] and [REDACTED].",
    );
    assert.equal(
      redactObfuscate("alice@example.com 1.2.3.4", "redactAll", "hidden@mask.io"),
      "hidden@mask.io hidden@mask.io",
    );
    assert.equal(run(redactObfuscateCommand, "hi a@b.co", { mode: "redactEmail", replacement: "***" }).output, "hi ***");
    assert.equal(redactObfuscate("", "redactAll"), "");
  });

  it("obfuscates words with matching-length alphanumeric strings and chars preserving whitespace", () => {
    const input = "Hello, world! 123\n\tfoo";
    const wordsOut = redactObfuscate(input, "obfuscateWords");
    assert.match(wordsOut, /^[A-Za-z0-9]{5}, [A-Za-z0-9]{5}! [A-Za-z0-9]{3}\n\t[A-Za-z0-9]{3}$/);

    const charsOut = redactObfuscate("a-b c!\n\tde", "obfuscateChars");
    assert.match(charsOut, /^[A-Za-z0-9]{3} [A-Za-z0-9]{2}\n\t[A-Za-z0-9]{2}$/);
    assert.equal(redactObfuscate("", "obfuscateWords"), "");
  });
});

describe("extractInformation", () => {
  it("preserves regex capture, named groups, escapes, and error handling", () => {
    assert.equal(
      extractInformation("Visit https://example.com today", "https?://\\S+", "$&", DEFAULT_SETTINGS).output,
      "https://example.com",
    );
    assert.equal(
      extractInformation("id=42 name=alice", "id=(?<id>\\d+) name=(?<name>\\w+)", "$<name>:$<id> ($$1)", DEFAULT_SETTINGS)
        .output,
      "alice:42 ($1)",
    );
    assert.equal(
      extractInformation("ab", "(a)(b)", "$12:$1\\n$2\\\\n", DEFAULT_SETTINGS).output,
      "a2:a\nb\\n",
    );
    assert.equal(
      run(extractInformationCommand, "ID=9\nid=10", { filter: "id=(\\d+)", replacement: "$1" }, { ...DEFAULT_SETTINGS, caseSensitiveFiltering: false }).output,
      "9\n10",
    );
    assert.throws(() => extractInformation("a", "", "$1", DEFAULT_SETTINGS), /cannot be empty/i);
    assert.throws(() => extractInformation("a", "(a)", "", DEFAULT_SETTINGS), /cannot be empty/i);
    assert.throws(() => extractInformation("a", "[", "$1", DEFAULT_SETTINGS), /invalid regular expression/i);
  });
});

describe("extractPatterns", () => {
  it("extracts emails and supports unique deduplication", () => {
    const input = "a@example.com, b+1@sub.example.co.uk; a@example.com. Not an email: @alice";
    const all = extractPatterns(input, "emails", false);
    assert.equal(all.output, "a@example.com\nb+1@sub.example.co.uk\na@example.com");
    assert.match(all.message, /3/);

    const uniq = extractPatterns(input, "emails", true);
    assert.equal(uniq.output, "a@example.com\nb+1@sub.example.co.uk");
    assert.match(uniq.message, /2/);
  });

  it("extracts URLs cleanly with balanced parentheses and without trailing punctuation", () => {
    const input = "See https://en.wikipedia.org/wiki/Foo_(bar), (http://example.com/a), and ftp://files.test/x.zip!";
    assert.equal(
      extractPatterns(input, "urls", false).output,
      "https://en.wikipedia.org/wiki/Foo_(bar)\nhttp://example.com/a\nftp://files.test/x.zip",
    );
  });

  it("extracts IPv4 and IPv6 while rejecting invalid octets and non-IP colons", () => {
    const input = [
      "valid4: 192.168.1.1, 10.0.0.255.",
      "invalid4: 256.1.1.1, 1.2.3.4.5, 999.0.0.1",
      "valid6: 2001:0db8:85a3:0000:0000:8a2e:0370:7334, 2001:db8::1, fe80::, ::1, ::ffff:192.0.2.128",
      "not6: std::vector, foo::bar, 12:34:56, 1:2:3:4:5:6:7:8:9",
    ].join("\n");
    assert.equal(
      extractPatterns(input, "ips", false).output,
      [
        "192.168.1.1",
        "10.0.0.255",
        "2001:0db8:85a3:0000:0000:8a2e:0370:7334",
        "2001:db8::1",
        "fe80::",
        "::1",
        "::ffff:192.0.2.128",
      ].join("\n"),
    );
  });

  it("extracts integers, floats, negative, and scientific numbers", () => {
    const input = "vals: 42, -3.14, +7, .5, 1e10, -2.5E-3, end=9. ignore foo123 and 1.2.3";
    assert.equal(extractPatterns(input, "numbers", false).output, "42\n-3.14\n+7\n.5\n1e10\n-2.5E-3\n9");
  });

  it("extracts ISO, slash/dash, and Month DD, YYYY dates", () => {
    const input =
      "ISO 2024-01-15 and 2024-02-20T10:30:00Z, slash 03/25/2025, dash 12-31-24, name January 5, 2024 and Dec 31st 2025. Bad: 2024-13-45 01/15-2024";
    assert.equal(
      extractPatterns(input, "dates", false).output,
      "2024-01-15\n2024-02-20\n03/25/2025\n12-31-24\nJanuary 5, 2024\nDec 31st 2025",
    );
  });

  it("extracts Unix and Windows filepaths without matching URL path segments", () => {
    const input =
      "Unix /etc/hosts, /var/log/app.log., ~/docs/notes.md; Win C:\\Users\\alice\\report.pdf and D:\\a\\b.txt.; URL https://example.com/path/to/file.html";
    assert.equal(
      extractPatterns(input, "filepaths", false).output,
      "/etc/hosts\n/var/log/app.log\n~/docs/notes.md\nC:\\Users\\alice\\report.pdf\nD:\\a\\b.txt",
    );
  });

  it("extracts @mentions without matching inside emails", () => {
    const input = "Email alice@example.com or a.b+c@domain.org; ping @alice, (@bob_99), @carol.dev.";
    assert.equal(extractPatterns(input, "mentions", false).output, "@alice\n@bob_99\n@carol.dev");
  });

  it("extracts ASCII and Unicode #hashtags without matching headings, entities, or URL fragments", () => {
    const input = "##heading &#39;x&#39; https://example.com/p#frag #hello #café #سلام #TypeScript_5";
    assert.equal(extractPatterns(input, "hashtags", false).output, "#hello\n#café\n#سلام\n#TypeScript_5");
  });

  it("returns empty result with 0 count for empty input and works via command", () => {
    const empty = run(extractPatternsCommand, "", { pattern: "emails", unique: "yes" });
    assert.equal(empty.output, "");
    assert.match(empty.message, /0/);
  });
});

describe("filterLines", () => {
  const input = "alpha\nBETA\ngamma\nalpha 2";

  it("filters include/exclude with string and regex respecting caseSensitiveFiltering", () => {
    assert.equal(
      filterLines(input, "alpha", { filterType: "include", sourceType: "string", target: "replace", settings: DEFAULT_SETTINGS }).output,
      "alpha\nalpha 2",
    );
    assert.equal(
      filterLines(input, "beta", {
        filterType: "include",
        sourceType: "string",
        target: "replace",
        settings: { ...DEFAULT_SETTINGS, caseSensitiveFiltering: false },
      }).output,
      "BETA",
    );
    assert.equal(
      filterLines(input, "^alpha$", { filterType: "exclude", sourceType: "regex", target: "replace", settings: DEFAULT_SETTINGS }).output,
      "BETA\ngamma\nalpha 2",
    );
  });

  it("supports copy and cut targets with clipboardText", () => {
    const copied = filterLines(input, "alpha", {
      filterType: "include",
      sourceType: "string",
      target: "copy",
      settings: DEFAULT_SETTINGS,
    });
    assert.equal(copied.copyOnly, true);
    assert.equal(copied.output, "alpha\nalpha 2");
    assert.equal(copied.clipboardText, "alpha\nalpha 2");

    const cut = run(filterLinesIncludeCommand, "alpha\r\nBETA\r\nalpha 2\r\n", {
      filter: "alpha",
      sourceType: "string",
      target: "cut",
    });
    assert.equal(cut.output, "BETA\r\n");
    assert.equal(cut.clipboardText, "alpha\r\nalpha 2");
    assert.equal(cut.copyOnly, undefined);
  });

  it("supports exclude command, empty input, and error validation", () => {
    assert.equal(run(filterLinesExcludeCommand, "a\nb\nc", { filter: "b" }).output, "a\nc");
    assert.equal(
      filterLines("", "a", { filterType: "include", sourceType: "string", target: "replace", settings: DEFAULT_SETTINGS }).output,
      "",
    );
    assert.throws(
      () => filterLines("a", "", { filterType: "include", sourceType: "string", target: "replace", settings: DEFAULT_SETTINGS }),
      /cannot be empty/i,
    );
    assert.throws(
      () => filterLines("a", "[", { filterType: "include", sourceType: "regex", target: "replace", settings: DEFAULT_SETTINGS }),
      /invalid regular expression/i,
    );
  });
});

// ---------------------------------------------------------------------------
// Phase 5 upgrades
// ---------------------------------------------------------------------------

describe("Phase 5: sanitize, extract, filter, and historyFilter upgrades", () => {
  it("trimLines strips only specified characters when chars is provided", () => {
    assert.equal(trimLines("--a-b--", "both", "-"), "a-b");
    assert.equal(trimLines("--a-b--", "start", "-"), "a-b--");
    assert.equal(trimLines("--a-b--", "end", "-"), "--a-b");
    assert.equal(trimLines("  --a--  ", "both", "-"), "  --a--  ");
    assert.equal(trimLines(",,a,b,,", "both", ","), "a,b");
    assert.equal(trimLines("  a  ", "both", ""), "a");

    const charsParam = trimLinesCommand.parameters.find((p) => p.name === "chars");
    assert.equal(charsParam.inline, false);
    assert.equal(run(trimLinesCommand, "--a-b--", { direction: "both", chars: "-" }).output, "a-b");
  });

  it("cleanWhitespace supports maxBlankLines on surplus modes", () => {
    // 5 consecutive empty lines between a and b => 6 newlines
    // maxBlankLines is the maximum number of consecutive blank lines kept.
    assert.equal(cleanWhitespace("a\n\n\n\n\n\nb", "removeEmptySurplus", 2), "a\n\n\nb");
    assert.equal(cleanWhitespace("a\n\n\n\n\n\nb", "removeEmptySurplus", 3), "a\n\n\n\nb");
    assert.equal(cleanWhitespace("a\n\n\n\n\n\nb", "removeEmptySurplus", 1), "a\n\nb");
    assert.equal(cleanWhitespace("a\n\n\n\n\n\nb", "removeEmptySurplus", 0), "a\nb");
    assert.equal(cleanWhitespace("a\n\n\n\n\n\nb", "removeEmptySurplus"), "a\n\nb");
    assert.equal(cleanWhitespace("a\n   \n\t\n   \n\nb", "removeBlankSurplus", 2), "a\n   \n\t\nb");
    assert.throws(() => cleanWhitespace("a\nb", "removeEmptySurplus", -1), /non-negative integer/i);

    const maxParam = cleanWhitespaceCommand.parameters.find((p) => p.name === "maxBlankLines");
    assert.equal(maxParam.inline, false);
    assert.match(maxParam.label, /blank/i);
    assert.equal(
      run(cleanWhitespaceCommand, "a\n\n\n\n\n\nb", { mode: "removeEmptySurplus", maxBlankLines: "2" }).output,
      "a\n\n\nb",
    );
    assert.equal(
      run(cleanWhitespaceCommand, "a\n\n\n\n\n\nb", { mode: "removeEmptySurplus", maxBlankLines: "1" }).output,
      "a\n\nb",
    );
  });

  it("sanitizeText supports allowedControl and reports preserved chars in command message", () => {
    const input = "a\u0000b\u0007c\td\ne\rf";
    assert.equal(sanitizeText(input, "control", "tab,newline"), "abc\td\nef");
    assert.equal(sanitizeText(input, "control", "none"), "abcdef");
    assert.equal(sanitizeText(input, "control", "tab,newline,cr"), "abc\td\ne\rf");

    const allowedParam = sanitizeTextCommand.parameters.find((p) => p.name === "allowedControl");
    assert.equal(allowedParam.inline, false);
    assert.equal(allowedParam.defaultValue, "tab,newline");

    const res = run(sanitizeTextCommand, "a\u0000\tb\nc", { mode: "control" });
    assert.equal(res.output, "a\tb\nc");
    assert.match(res.message, /tab/i);
    assert.match(res.message, /newline/i);
  });

  it("unicodeNormalize supports changedOnly report showing changes before applying while keeping normalized output", () => {
    const decomposed = "ae\u0301b";
    assert.equal(unicodeNormalizeLines(decomposed, "nfc"), "a\u00e9b");
    assert.equal(formatUnicodeNormalizationChanges(decomposed, "nfc").output, "U+0065 U+0301 -> U+00E9");
    assert.equal(formatUnicodeNormalizationChanges("abc", "nfc").changeCount, 0);
    assert.equal(formatUnicodeNormalizationChanges("abc", "nfc").output, "");

    const reportParam = unicodeNormalizeCommand.parameters.find((p) => p.name === "report");
    assert.equal(reportParam.inline, false);
    const res = run(unicodeNormalizeCommand, "e\u0301", { form: "nfc", report: "changedOnly" });
    assert.equal(res.output, "\u00e9");
    assert.equal(res.report, "U+0065 U+0301 -> U+00E9");
    assert.equal(res.message, "1 changed character");

    const unchanged = run(unicodeNormalizeCommand, "abc", { form: "nfc", report: "changedOnly" });
    assert.equal(unchanged.output, "abc");
    assert.equal(unchanged.report, "No characters changed.");
    assert.equal(unchanged.message, "0 changed characters");

    const normal = run(unicodeNormalizeCommand, "e\u0301", { form: "nfc" });
    assert.equal(normal.output, "\u00e9");
    assert.equal(normal.report, undefined);
  });

  it("A21: unicodeNormalize supports optional Persian letter mapping (ي→ی, ك→ک) across all 4 forms", () => {
    const persianParam = unicodeNormalizeCommand.parameters.find((p) => p.name === "normalizePersian");
    assert.ok(persianParam);
    assert.equal(persianParam.inline, false);
    assert.equal(persianParam.defaultValue, "no");

    const source = "\u0645\u064A\u200C\u0643\u0646\u0645"; // مي\u200Cكنم
    const expected = "\u0645\u06CC\u200C\u06A9\u0646\u0645"; // می\u200Cکنم

    for (const form of ["nfc", "nfd", "nfkc", "nfkd"]) {
      const res = run(unicodeNormalizeCommand, source, { form, report: "changedOnly", normalizePersian: "yes" });
      assert.equal(res.output, expected, `form=${form} output`);
      assert.equal(res.message, "2 changed characters", `form=${form} message`);
      assert.ok(res.report.includes("U+064A") && res.report.includes("U+06CC"), `form=${form} report ي→ی`);
      assert.ok(res.report.includes("U+0643") && res.report.includes("U+06A9"), `form=${form} report ك→ک`);
    }

    // Preserves ZWNJ, emoji, newlines, and only maps ي and ك (leaves other Arabic letters untouched)
    const mixed = `${source} 😀\r\nكتاب مدرسة ةؤإأى\r\n`;
    const mixedRes = run(unicodeNormalizeCommand, mixed, {
      form: "nfc",
      report: "changedOnly",
      normalizePersian: "yes",
    });
    assert.equal(mixedRes.output, `${expected} 😀\r\nکتاب مدرسة ةؤإأى\r\n`);
    assert.equal(mixedRes.message, "3 changed characters");

    // Disabled (explicit "no" and omitted legacy param) leaves Arabic letters untouched
    const offRes = run(unicodeNormalizeCommand, source, { form: "nfc", report: "changedOnly", normalizePersian: "no" });
    assert.equal(offRes.output, source);
    assert.equal(offRes.report, "No characters changed.");
    assert.equal(offRes.message, "0 changed characters");

    const omittedRes = run(unicodeNormalizeCommand, source, { form: "nfc", report: "changedOnly" });
    assert.equal(omittedRes.output, source);
    assert.equal(omittedRes.report, "No characters changed.");
  });

  it("truncateLines supports word boundary truncation including Persian text", () => {
    assert.equal(truncateLines("سلام دوستان", 8, "end", "…", "word"), "سلام…");
    assert.equal(truncateLines("hello world foo", 12, "end", "…", "word"), "hello world…");
    assert.equal(truncateLines("supercalifragilistic", 8, "end", "…", "word"), "superca…");
    assert.equal(truncateLines("one two three four", 11, "start", "…", "word"), "…three four");

    const boundaryParam = truncateLinesCommand.parameters.find((p) => p.name === "boundary");
    assert.equal(boundaryParam.inline, false);
    assert.equal(
      run(truncateLinesCommand, "سلام دوستان", {
        maxLength: "8",
        position: "end",
        ellipsis: "…",
        boundary: "word",
      }).output,
      "سلام…",
    );
  });

  it("redactObfuscate supports consistent per-run pseudonym labels", () => {
    const input =
      "a@example.com contacted b@example.com, then a@example.com again from 10.0.0.1 and 10.0.0.2 (10.0.0.1) via https://a.test and https://b.test and https://a.test.";
    const out = redactObfuscate(input, "redactAll", "[REDACTED]", true);
    assert.equal(
      out,
      "[EMAIL_1] contacted [EMAIL_2], then [EMAIL_1] again from [IP_1] and [IP_2] ([IP_1]) via [URL_1] and [URL_2] and [URL_1].",
    );

    const consistentParam = redactObfuscateCommand.parameters.find((p) => p.name === "consistent");
    assert.equal(consistentParam.inline, false);
    assert.equal(
      run(redactObfuscateCommand, "A@b.co and a@b.co and c@d.co", { mode: "redactEmail", consistent: "yes" }).output,
      "[EMAIL_1] and [EMAIL_1] and [EMAIL_2]",
    );
  });

  it("extractInformation supports includePosition with 1-based line:col", () => {
    const input = "line1 no match\n  id=42 rest\n    id=99";
    const res = extractInformation(input, "id=(\\d+)", "$1", DEFAULT_SETTINGS, { includePosition: true });
    assert.equal(res.output, "2:3: 42\n3:5: 99");
    assert.equal(res.message, "Extracted 2 item(s)");

    const posParam = extractInformationCommand.parameters.find((p) => p.name === "includePosition");
    assert.equal(posParam.inline, false);
    assert.equal(
      run(extractInformationCommand, "ok\n  id=42", { filter: "id=(\\d+)", replacement: "$1", includePosition: "yes" })
        .output,
      "2:3: 42",
    );
  });

  it("extractPatterns extracts UUIDs and filters by version", () => {
    const v4 = "550e8400-e29b-41d4-a716-446655440000";
    const v7 = "018f3f9a-7c2b-7abc-8def-1234567890ab";
    const input = `ids: ${v4}, ${v7}, ${v4}`;

    assert.equal(extractPatterns(input, "uuids", false, { uuidVersion: "any" }).output, `${v4}\n${v7}\n${v4}`);
    assert.equal(extractPatterns(input, "uuids", true, { uuidVersion: "any" }).output, `${v4}\n${v7}`);
    assert.equal(extractPatterns(input, "uuids", false, { uuidVersion: "7" }).output, v7);
    assert.equal(extractPatterns(input, "uuids", false, { uuidVersion: "4" }).output, `${v4}\n${v4}`);
    assert.equal(extractPatterns(input, "uuids", false, { uuidVersion: "1" }).output, "");

    const verParam = extractPatternsCommand.parameters.find((p) => p.name === "uuidVersion");
    assert.equal(verParam.inline, false);
    assert.equal(
      run(extractPatternsCommand, input, { pattern: "uuids", unique: "no", uuidVersion: "7" }).output,
      v7,
    );
  });

  it("evaluateRegexTestCases returns per-case counts, matches, and pass/fail status", () => {
    const results = evaluateRegexTestCases("\\d+", "g", [
      { input: "x2", expectedCount: 1 },
      { input: "abc", expectedCount: 0 },
      { input: "a1 b22", expectedCount: 1 },
    ]);
    assert.equal(results.length, 3);
    assert.equal(results[0].actualCount, 1);
    assert.equal(results[0].matches[0].match, "2");
    assert.equal(results[0].passed, true);
    assert.equal(results[1].actualCount, 0);
    assert.equal(results[1].matches.length, 0);
    assert.equal(results[1].passed, true);
    assert.equal(results[2].actualCount, 2);
    assert.equal(results[2].passed, false);

    const invalid = evaluateRegexTestCases("[", "g", [{ input: "a", expectedCount: 0 }]);
    assert.equal(invalid[0].passed, false);
    assert.ok(invalid[0].error);
  });

  it("filterLinesInclude merges overlapping contextBefore/contextAfter without duplicates", () => {
    const lines = ["L1", "L2", "L3 match", "L4 match", "L5", "L6"].join("\n");
    const res = filterLines(lines, "match", {
      filterType: "include",
      sourceType: "string",
      target: "replace",
      settings: DEFAULT_SETTINGS,
      contextBefore: 1,
      contextAfter: 1,
    });
    assert.equal(res.output, "L2\nL3 match\nL4 match\nL5");
    assert.equal(res.message, "4 of 6 line(s) matched");

    const beforeParam = filterLinesIncludeCommand.parameters.find((p) => p.name === "contextBefore");
    const afterParam = filterLinesIncludeCommand.parameters.find((p) => p.name === "contextAfter");
    assert.equal(beforeParam.inline, false);
    assert.equal(afterParam.inline, false);

    const cmdRes = run(filterLinesIncludeCommand, lines, {
      filter: "match",
      contextBefore: "1",
      contextAfter: "1",
    });
    assert.equal(cmdRes.output, "L2\nL3 match\nL4 match\nL5");
  });

  it("filterLinesExclude excludes delimited multiline blocks and validates markers", () => {
    const input = ["before", "/* START */", "inside 1", "inside 2", "/* END */", "after"].join("\n");
    const res = filterLines(input, "", {
      filterType: "exclude",
      sourceType: "string",
      target: "replace",
      settings: DEFAULT_SETTINGS,
      blockStart: "/* START */",
      blockEnd: "/* END */",
    });
    assert.equal(res.output, "before\nafter");

    const fenced = ["keep1", "```", "code", "```", "keep2"].join("\n");
    assert.equal(
      run(filterLinesExcludeCommand, fenced, { filter: "", blockStart: "```", blockEnd: "```" }).output,
      "keep1\nkeep2",
    );

    const startParam = filterLinesExcludeCommand.parameters.find((p) => p.name === "blockStart");
    const endParam = filterLinesExcludeCommand.parameters.find((p) => p.name === "blockEnd");
    assert.equal(startParam.inline, false);
    assert.equal(endParam.inline, false);

    assert.throws(
      () => run(filterLinesExcludeCommand, "a\nb", { filter: "", blockStart: "START" }),
      /both block start and block end/i,
    );
    assert.throws(() => run(filterLinesExcludeCommand, "a\nb", { filter: "" }), /cannot be empty/i);
  });

  it("historyFilter supports scoped and age-based filtering plus legacy plain strings", () => {
    const now = Date.parse("2026-12-28T00:00:00Z");
    const day = 86_400_000;
    const entries = [
      { value: "old", createdAt: now - 40 * day },
      { value: "recent", createdAt: now - 5 * day },
      "legacy-plain-string",
    ];

    assert.deepEqual(getHistoryKeysForScope("filter"), ["history.filterText-string"]);
    assert.deepEqual(getHistoryKeysForScope("extract"), ["history.extractInfo-filter", "history.extractInfo-replacement"]);
    assert.equal(shouldClearHistoryKey("history.extractInfo-filter", "filter"), false);
    assert.equal(shouldClearHistoryKey("history.extractInfo-filter", "extract"), true);
    assert.equal(shouldClearHistoryKey("recentOutputs", "both"), false);

    const ageFiltered = filterHistoryEntries(entries, { scope: "filter", entryCategory: "filter", olderThanDays: 30, now });
    assert.equal(ageFiltered.removed.length, 1);
    assert.equal(ageFiltered.removed[0].value, "old");
    assert.equal(ageFiltered.kept.length, 2);

    const outOfScope = filterHistoryEntries(entries, { scope: "extract", entryCategory: "filter" });
    assert.equal(outOfScope.removed.length, 0);
    assert.equal(outOfScope.kept.length, 3);

    const clearAllInScope = filterHistoryEntries(entries, { scope: "both", entryCategory: "extract" });
    assert.equal(clearAllInScope.removed.length, 3);
    assert.equal(clearAllInScope.kept.length, 0);

    const byKey = filterHistoryByKey(
      {
        "history.filterText-string": [{ value: "keep-filter", createdAt: now - 10 * day }],
        "history.extractInfo-filter": [{ value: "drop-extract", createdAt: now - 10 * day }],
        "recentOutputs": [{ value: "keep-output", createdAt: now - 100 * day }],
      },
      { scope: "extract", now },
    );
    assert.equal(byKey.removedCount, 1);
    assert.equal(byKey.store["history.filterText-string"].length, 1);
    assert.equal(byKey.store["history.extractInfo-filter"].length, 0);
    assert.equal(byKey.store["recentOutputs"].length, 1);
  });
});
