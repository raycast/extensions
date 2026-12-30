const assert = require("node:assert/strict");
const test = require("node:test");

const { runDefinition } = require("../src/lib/execute.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const { countStats, deduplicateLines, keepRandomLines, countOccurrences } = require("../src/lib/transforms/count.ts");
const {
  COUNT_COMMANDS,
  countStatsCommand,
  deduplicateLinesCommand,
  keepRandomLinesCommand,
  inspectTextCommand,
} = require("../src/lib/registry/count.ts");
const { sortLines, sortLineWords, sortJsonKeys } = require("../src/lib/transforms/sort.ts");
const {
  SORT_COMMANDS,
  sortLinesCommand,
  sortLinesAtColumnCommand,
  sortLineWordsCommand,
  sortJsonKeysCommand,
  reverseLinesCommand,
  shuffleLinesCommand,
} = require("../src/lib/registry/sort.ts");

function makeCtx(input, params = {}, settings = {}) {
  return {
    input,
    clipboard: "",
    params,
    settings: { ...DEFAULT_SETTINGS, ...settings },
  };
}

// ---------- Registry shape checks ----------

test("COUNT_COMMANDS exports all commands with explicit cliName and category Count", () => {
  assert.deepEqual(COUNT_COMMANDS, [
    countStatsCommand,
    deduplicateLinesCommand,
    keepRandomLinesCommand,
    inspectTextCommand,
  ]);
  assert.equal(countStatsCommand.lineBased, false);
  for (const cmd of COUNT_COMMANDS) {
    assert.equal(cmd.category, "Count");
    assert.match(cmd.cliName, /^cmd-/);
    assert.equal(typeof cmd.execute, "function");
  }
});

test("SORT_COMMANDS exports all commands with explicit cliName and category Sort", () => {
  assert.deepEqual(SORT_COMMANDS, [
    sortLinesCommand,
    sortLinesAtColumnCommand,
    sortLineWordsCommand,
    sortJsonKeysCommand,
    reverseLinesCommand,
    shuffleLinesCommand,
  ]);
  assert.equal(sortJsonKeysCommand.lineBased, false);
  assert.equal(reverseLinesCommand.instant, true);
  assert.equal(shuffleLinesCommand.instant, true);
  for (const cmd of SORT_COMMANDS) {
    assert.equal(cmd.category, "Sort");
    assert.match(cmd.cliName, /^cmd-/);
    assert.equal(typeof cmd.execute, "function");
  }
  const sortMethods = sortLinesCommand.parameters.find((p) => p.name === "method").options.map((o) => o.value);
  assert.ok(sortMethods.includes("alphabeticalInsensitive"));
  assert.ok(sortMethods.includes("natural"));
  assert.equal(sortMethods.length, 12);
});

// ---------- countStats ----------

test("countStats summary handles empty, normal, unicode/graphemes, and CRLF", () => {
  const empty = countStats("", { mode: "summary" });
  assert.equal(
    empty.output,
    [
      "Lines: 0",
      "Non-empty lines: 0",
      "Words: 0",
      "Unique words: 0",
      "Characters: 0",
      "Graphemes: 0",
      "UTF-8 bytes: 0",
    ].join("\n"),
  );

  const normal = countStats("Hello world\r\n\r\nhello again", {
    mode: "summary",
    sensitivity: "insensitive",
  });
  assert.match(normal.output, /^Lines: 3$/m);
  assert.match(normal.output, /^Non-empty lines: 2$/m);
  assert.match(normal.output, /^Words: 4$/m);
  assert.match(normal.output, /^Unique words: 3$/m);

  const sensitive = countStats("Hello world\r\nhello", {
    mode: "summary",
    sensitivity: "sensitive",
  });
  assert.match(sensitive.output, /^Unique words: 3$/m);

  // Family emoji is 1 grapheme, 11 UTF-16 code units, 25 UTF-8 bytes
  const family = "👨‍👩‍👧‍👦";
  const uni = countStats(family, { mode: "summary" });
  assert.match(uni.output, /^Characters: 11$/m);
  assert.match(uni.output, /^Graphemes: 1$/m);
  assert.match(uni.output, /^UTF-8 bytes: 25$/m);
});

test("countStats words and uniqueWords", () => {
  assert.equal(countStats("", { mode: "words" }).output, "0");
  assert.equal(countStats("one, two — three!", { mode: "words" }).output, "3");
  assert.equal(countStats("", { mode: "uniqueWords" }).output, "0 unique words");

  const uniqSensitive = countStats("Foo bar foo Bar", { mode: "uniqueWords", sensitivity: "sensitive" });
  assert.equal(uniqSensitive.output, "4 unique word(s):\nFoo\nbar\nfoo\nBar");
  assert.equal(uniqSensitive.message, "4 unique word(s)");

  const uniqInsensitive = countStats("Foo bar foo Bar", { mode: "uniqueWords", sensitivity: "insensitive" });
  assert.equal(uniqInsensitive.output, "2 unique word(s):\nFoo\nbar");
  assert.equal(uniqInsensitive.message, "2 unique word(s)");
});

test("countStats lineOccurrences and lineOccurrencesAdjacent match countOccurrences behavior", () => {
  assert.deepEqual(countStats("", { mode: "lineOccurrences" }), {
    output: "",
    message: "0 unique entry(ies)",
  });

  const input = "a\r\nb\r\na\r\na\r\nb";
  assert.equal(countStats(input, { mode: "lineOccurrences" }).output, "3\ta\n2\tb");
  assert.equal(countStats(input, { mode: "lineOccurrencesAdjacent" }).output, "1\ta\n1\tb\n2\ta\n1\tb");
  assert.deepEqual(countOccurrences(input, { onlyAdjacent: false }), {
    output: "3\ta\n2\tb",
    message: "2 unique entry(ies)",
  });

  const mixed = "Apple\napple\nBANANA";
  assert.equal(
    countStats(mixed, { mode: "lineOccurrences", sensitivity: "insensitive" }).output,
    "2\tApple\n1\tBANANA",
  );
  assert.equal(
    countStats(mixed, { mode: "lineOccurrences", sensitivity: "sensitive" }).output,
    "1\tApple\n1\tapple\n1\tBANANA",
  );
});

test("countStats duplicateLineCount returns only lines occurring > 1 time with total duplicate message", () => {
  assert.equal(countStats("", { mode: "duplicateLineCount" }).output, "");
  assert.equal(countStats("a\nb\nc", { mode: "duplicateLineCount" }).output, "");
  assert.equal(countStats("a\nb\nc", { mode: "duplicateLineCount" }).message, "0 duplicate line(s)");

  const res = countStats("x\ny\nx\nz\ny\nx", { mode: "duplicateLineCount" });
  assert.equal(res.output, "3\tx\n2\ty");
  assert.match(res.message, /2 unique duplicate line\(s\)/);
  assert.match(res.message, /5 total duplicate lines/);

  const ci = countStats("Foo\nfoo\nbar", { mode: "duplicateLineCount", sensitivity: "insensitive" });
  assert.equal(ci.output, "2\tFoo");
});

test("countStats wordFrequency sorts descending by count then alphabetically", () => {
  assert.equal(countStats("", { mode: "wordFrequency" }).output, "");
  const res = countStats("banana apple cherry apple banana date", { mode: "wordFrequency" });
  assert.equal(res.output, "2\tapple\n2\tbanana\n1\tcherry\n1\tdate");
  assert.equal(res.message, "4 unique word(s)");

  const ci = countStats("Go go RUST rust rust", { mode: "wordFrequency", sensitivity: "insensitive" });
  assert.equal(ci.output, "3\tRUST\n2\tGo");
});

test("countStats charFrequency is grapheme-aware and skips CR/LF", () => {
  assert.equal(countStats("", { mode: "charFrequency" }).output, "");
  assert.equal(countStats("\r\n\n\r", { mode: "charFrequency" }).output, "");

  const res = countStats("e\u0301b\r\na👨‍👩‍👧‍👦e\u0301", { mode: "charFrequency" });
  assert.equal(res.output, "2\te\u0301\n1\t👨‍👩‍👧‍👦\n1\ta\n1\tb");

  const ci = countStats("AaB", { mode: "charFrequency", sensitivity: "insensitive" });
  assert.equal(ci.output, "2\tA\n1\tB");
});

test("countStatsCommand routes params properly", () => {
  const res = countStatsCommand.execute(makeCtx("Hello hello", { mode: "words", sensitivity: "insensitive" }));
  assert.equal(res.output, "2");
});

// ---------- deduplicateLines ----------

test("deduplicateLines supports all modes and sensitivity options", () => {
  const input = "a\r\nA\r\nb\r\nb\r\na\r\nc";
  assert.equal(deduplicateLines(input, { mode: "removeAll", sensitivity: "sensitive" }), "a\nA\nb\nc");
  assert.equal(deduplicateLines(input, { mode: "removeAll", sensitivity: "insensitive" }), "a\nb\nc");
  assert.equal(deduplicateLines(input, { mode: "removeAdjacent", sensitivity: "sensitive" }), "a\nA\nb\na\nc");
  assert.equal(deduplicateLines(input, { mode: "removeAdjacent", sensitivity: "insensitive" }), "a\nb\na\nc");
  assert.equal(deduplicateLines(input, { mode: "keepDuplicates", sensitivity: "sensitive" }), "b\na");
  assert.equal(deduplicateLines(input, { mode: "keepDuplicates", sensitivity: "insensitive" }), "A\nb");
  assert.equal(deduplicateLines(input, { mode: "keepDuplicatesAdjacent", sensitivity: "sensitive" }), "b");
  assert.equal(deduplicateLines(input, { mode: "keepDuplicatesAdjacent", sensitivity: "insensitive" }), "A\nb");
  assert.equal(deduplicateLines(input, { mode: "keepUniques", sensitivity: "sensitive" }), "A\nc");
  assert.equal(deduplicateLines(input, { mode: "keepUniques", sensitivity: "insensitive" }), "c");
  assert.equal(deduplicateLines("", { mode: "removeAll" }), "");
  assert.equal(deduplicateLines("", { mode: "keepDuplicates" }), "");
  assert.equal(deduplicateLines("", { mode: "keepUniques" }), "");

  assert.equal(
    deduplicateLinesCommand.execute(makeCtx("x\nX\ny", { mode: "keepUniques", sensitivity: "insensitive" })).output,
    "y",
  );
});

// ---------- keepRandomLines ----------

test("keepRandomLines keeps expected count/percentage and validates errors", () => {
  const input = "1\r\n2\r\n3\r\n4\r\n5\r\n6\r\n7\r\n8\r\n9\r\n10";
  const picked = keepRandomLines(input, 3, "integer").split("\n");
  assert.equal(picked.length, 3);
  const indices = picked.map((x) => Number(x));
  assert.deepEqual(
    indices,
    [...indices].sort((a, b) => a - b),
  );

  const pct = keepRandomLines(input, 50, "percentage").split("\n");
  assert.equal(pct.length, 5);

  assert.equal(keepRandomLines("a\nb", 10, "integer"), "a\nb");
  assert.equal(keepRandomLines("a", 50, "percentage"), "");

  assert.throws(() => keepRandomLines(input, 0, "integer"), /positive number/i);
  assert.throws(() => keepRandomLines(input, 0, "percentage"), /between 1 and 99/i);
  assert.throws(() => keepRandomLines(input, 100, "percentage"), /between 1 and 99/i);
  assert.throws(() => keepRandomLines(input, Number.NaN, "integer"), /valid number/i);

  assert.throws(
    () => keepRandomLinesCommand.execute(makeCtx(input, { unit: "integer", amount: "abc" })),
    /valid integer/i,
  );
});

// ---------- sortLines ----------

test("sortLines supports alphabeticalInsensitive and natural plus existing methods", () => {
  assert.equal(sortLines("banana\r\nApple\r\ncherry", "alphabeticalInsensitive", "ascending"), "Apple\nbanana\ncherry");
  assert.equal(
    sortLines("banana\r\nApple\r\ncherry", "alphabeticalInsensitive", "descending"),
    "cherry\nbanana\nApple",
  );

  assert.equal(sortLines("item10\nitem2\nitem1\nItem20", "natural", "ascending"), "item1\nitem2\nitem10\nItem20");
  assert.equal(sortLines("item10\nitem2\nitem1\nItem20", "natural", "descending"), "Item20\nitem10\nitem2\nitem1");

  assert.equal(sortLines("10\n2\n-5\n3.5\nnotnum", "decimal", "ascending"), "-5\n2\n3.5\n10\nnotnum");
  assert.equal(sortLines("0xff\n0x10\n-0x2", "hexadecimal", "ascending"), "-0x2\n0x10\n0xff");
  assert.equal(sortLines("1.10.0\n1.2.0\n2.0.0", "semver", "ascending"), "1.2.0\n1.10.0\n2.0.0");
  assert.equal(sortLines("10.0.0.10\n10.0.0.2\n10.0.0.1", "ipAddress", "ascending"), "10.0.0.1\n10.0.0.2\n10.0.0.10");
  assert.equal(sortLines("a\nb\nc", "graphemeCount", "ascending"), "a\nb\nc");
  assert.equal(sortLines("👨‍👩‍👧‍👦\nab", "graphemeCount", "ascending"), "👨‍👩‍👧‍👦\nab");
  assert.equal(sortLines("", "natural", "ascending"), "");

  assert.throws(() => sortLines("not-semver", "semver", "ascending"), /invalid semantic version/i);
  assert.throws(() => sortLines("not-an-ip", "ipAddress", "ascending"), /invalid IP/i);
  assert.throws(() => sortLines("a\nb", "caseSensitiveAtColumn", "ascending", 0), /positive integer/i);

  assert.equal(reverseLinesCommand.execute(makeCtx("a\r\nb\r\nc")).output, "c\nb\na");
  const shuffled = shuffleLinesCommand.execute(makeCtx("a\nb\nc\nd")).output.split("\n");
  assert.deepEqual(shuffled.sort(), ["a", "b", "c", "d"]);

  assert.equal(
    sortLinesCommand.execute(makeCtx("file10\nfile2\nfile1", { method: "natural", direction: "ascending" })).output,
    "file1\nfile2\nfile10",
  );
  assert.equal(
    sortLinesAtColumnCommand.execute(makeCtx("a3\nb1\nc2", { column: "2", sensitivity: "sensitive" })).output,
    "b1\nc2\na3",
  );
});

test("A05: sortLines keeps fixed headerLines unchanged before full-text or paragraph sorting", () => {
  const headerParam = sortLinesCommand.parameters.find((p) => p.name === "headerLines");
  assert.ok(headerParam);
  assert.equal(headerParam.inline, false);
  assert.equal(headerParam.defaultValue, "0");

  const runDef = (input, params) => runDefinition(sortLinesCommand, makeCtx(input, params));

  // Header = 1 with Persian title and numeric ascending sort
  assert.equal(
    runDef("عنوان\n10\n2", { method: "decimal", direction: "ascending", headerLines: "1" }).output,
    "عنوان\n2\n10",
  );

  // Header omitted (defaults to 0) and explicit 0
  assert.equal(runDef("عنوان\n10\n2", { method: "decimal", direction: "ascending" }).output, "2\n10\nعنوان");
  assert.equal(
    runDef("عنوان\n10\n2", { method: "decimal", direction: "ascending", headerLines: "0" }).output,
    "2\n10\nعنوان",
  );

  // Descending sort
  assert.equal(
    runDef("عنوان\n2\n10\n5", { method: "decimal", direction: "descending", headerLines: "1" }).output,
    "عنوان\n10\n5\n2",
  );

  // Multiple headers
  assert.equal(
    runDef("H2\nH1\n3\n1\n2", { method: "decimal", direction: "ascending", headerLines: "2" }).output,
    "H2\nH1\n1\n2\n3",
  );

  // headerLines >= doc length leaves input unchanged
  assert.equal(
    runDef("H2\nH1", { method: "decimal", direction: "ascending", headerLines: "2" }).output,
    "H2\nH1",
  );
  assert.equal(
    runDef("H2\nH1", { method: "decimal", direction: "ascending", headerLines: "5" }).output,
    "H2\nH1",
  );

  // Negative and decimal rejected
  assert.throws(
    () => runDef("H\n2\n1", { method: "decimal", direction: "ascending", headerLines: "-1" }),
    /non-negative integer/i,
  );
  assert.throws(
    () => runDef("H\n2\n1", { method: "decimal", direction: "ascending", headerLines: "1.5" }),
    /valid integer/i,
  );

  // Paragraph scope splits header ONCE from document start before sorting each paragraph
  assert.equal(
    runDef("H1\nb\na\n\nd\nc", {
      method: "alphabeticalInsensitive",
      direction: "ascending",
      scope: "paragraphs",
      headerLines: "1",
    }).output,
    "H1\na\nb\n\nc\nd",
  );
  assert.equal(
    runDef("Header\n\n10\n2\n\n20\n5", {
      method: "decimal",
      direction: "ascending",
      scope: "paragraphs",
      headerLines: "1",
    }).output,
    "Header\n\n2\n10\n\n5\n20",
  );

  // CRLF and trailing newline preserved via runDefinition
  assert.equal(
    runDef("عنوان\r\n10\r\n2\r\n", { method: "decimal", direction: "ascending", headerLines: "1" }).output,
    "عنوان\r\n2\r\n10\r\n",
  );
});

// ---------- sortLineWords ----------

test("sortLineWords handles whitespace default, custom separator, methods, CRLF, and empty lines", () => {
  assert.equal(
    sortLineWords("cherry  apple   banana\r\n\r\ndog cat", "alphabetical", "ascending"),
    "apple banana cherry\n\ncat dog",
  );
  assert.equal(sortLineWords("banana Apple cherry", "alphabeticalInsensitive", "ascending"), "Apple banana cherry");
  assert.equal(sortLineWords("item10 item2 item1", "natural", "ascending"), "item1 item2 item10");
  assert.equal(sortLineWords("elephant cat doggy a", "length", "ascending"), "a cat doggy elephant");
  assert.equal(sortLineWords("elephant cat doggy a", "length", "descending"), "elephant doggy cat a");

  // Custom separator trims tokens and joins by separator
  assert.equal(sortLineWords(" c , a , b \r\n z , y ", "alphabetical", "ascending", ","), "a,b,c\ny,z");
  assert.equal(sortLineWords("", "alphabetical", "ascending", ","), "");
  assert.equal(sortLineWords("   ", "alphabetical", "ascending"), "");

  assert.equal(
    sortLineWordsCommand.execute(makeCtx("v10, v2, v1", { method: "natural", direction: "ascending", separator: "," }))
      .output,
    "v1,v2,v10",
  );
});

// ---------- sortJsonKeys ----------

test("sortJsonKeys recursively sorts object keys, preserves array order, supports indents, and rejects invalid JSON", () => {
  const input = '{"z":1,"a":{"d":4,"b":[{"y":2,"x":1},{"b":3,"a":4}]},"m":true}';
  const asc2 = sortJsonKeys(input, "ascending", "2");
  assert.equal(
    asc2,
    JSON.stringify(
      {
        a: {
          b: [
            { x: 1, y: 2 },
            { a: 4, b: 3 },
          ],
          d: 4,
        },
        m: true,
        z: 1,
      },
      null,
      2,
    ),
  );

  const descMin = sortJsonKeys('{"a":1,"c":{"x":1,"z":2},"b":[3,1,2]}', "descending", "minify");
  assert.equal(descMin, '{"c":{"z":2,"x":1},"b":[3,1,2],"a":1}');

  const asc4 = sortJsonKeys('{"b":1,"a":2}', "ascending", "4");
  assert.equal(asc4, '{\n    "a": 2,\n    "b": 1\n}');

  // Preserves primitives and handles __proto__ key safely
  assert.equal(
    sortJsonKeys('{"b":1,"__proto__":{"z":1,"a":2}}', "ascending", "minify"),
    '{"__proto__":{"a":2,"z":1},"b":1}',
  );
  assert.equal(sortJsonKeys("42", "ascending", "minify"), "42");
  assert.equal(sortJsonKeys("null", "ascending", "minify"), "null");

  assert.throws(() => sortJsonKeys("", "ascending", "2"), /Invalid JSON/i);
  assert.throws(() => sortJsonKeys("   ", "ascending", "2"), /Invalid JSON/i);
  assert.throws(() => sortJsonKeys("{bad json", "ascending", "2"), /Invalid JSON/i);

  assert.equal(
    sortJsonKeysCommand.execute(makeCtx('{"b":1,"a":2}', { direction: "descending", indent: "minify" })).output,
    '{"b":1,"a":2}',
  );
});

test("sortJsonKeys moves leading line and block comments with their keys (asc, desc, nested, arrays)", () => {
  const input = [
    "{",
    "  // z comment",
    '  "z": {',
    "    /* inner d */",
    '    "d": 4,',
    "    // inner b",
    '    "b": [',
    "      {",
    "        // item y",
    '        "y": 2,',
    "        /* item x */",
    '        "x": 1',
    "      }",
    "    ]",
    "  },",
    "  /* a comment */",
    '  "a": 1',
    "}",
  ].join("\n");

  const expectedAsc = [
    "{",
    "  /* a comment */",
    '  "a": 1,',
    "  // z comment",
    '  "z": {',
    "    // inner b",
    '    "b": [',
    "      {",
    "        /* item x */",
    '        "x": 1,',
    "        // item y",
    '        "y": 2',
    "      }",
    "    ],",
    "    /* inner d */",
    '    "d": 4',
    "  }",
    "}",
  ].join("\n");

  assert.equal(sortJsonKeys(input, "ascending", "2"), expectedAsc);

  const expectedDesc = [
    "{",
    "  // z comment",
    '  "z": {',
    "    /* inner d */",
    '    "d": 4,',
    "    // inner b",
    '    "b": [',
    "      {",
    "        // item y",
    '        "y": 2,',
    "        /* item x */",
    '        "x": 1',
    "      }",
    "    ]",
    "  },",
    "  /* a comment */",
    '  "a": 1',
    "}",
  ].join("\n");

  assert.equal(sortJsonKeys(input, "descending", "2"), expectedDesc);
});

test("sortJsonKeys moves inline and trailing comments with keys and manages commas accurately", () => {
  // Without trailing comma
  const withoutTrailing = ["{", '  "z": 1, // z note', '  "a": 2 // a note', "}"].join("\n");
  assert.equal(
    sortJsonKeys(withoutTrailing, "ascending", "2"),
    ["{", '  "a": 2, // a note', '  "z": 1 // z note', "}"].join("\n"),
  );

  // With trailing comma
  const withTrailing = ["{", '  "z": 1, // z note', '  "a": 2, // a note', "}"].join("\n");
  assert.equal(
    sortJsonKeys(withTrailing, "ascending", "2"),
    ["{", '  "a": 2, // a note', '  "z": 1, // z note', "}"].join("\n"),
  );

  // Block comment before comma stays attached to "z"
  const blockBeforeComma = '{ "z": 1 /* z note */, "a": 2 }';
  assert.equal(
    sortJsonKeys(blockBeforeComma, "ascending", "2"),
    ["{", '  "a": 2,', '  "z": 1 /* z note */', "}"].join("\n"),
  );

  // Single-line block comment after comma before next key attaches to "a"
  const blockBeforeNextKey = '{ "z": 1, /* a note */ "a": 2 }';
  assert.equal(
    sortJsonKeys(blockBeforeNextKey, "ascending", "2"),
    ["{", "  /* a note */", '  "a": 2,', '  "z": 1', "}"].join("\n"),
  );

  // Block comment after comma at end of line attaches to "z"
  const blockEndOfLine = ["{", '  "z": 1, /* z note */', '  "a": 2', "}"].join("\n");
  assert.equal(
    sortJsonKeys(blockEndOfLine, "ascending", "2"),
    ["{", '  "a": 2,', '  "z": 1 /* z note */', "}"].join("\n"),
  );

  // Multi-line nested object value with inline comment on closing brace
  const nestedInline = ["{", '  "z": {', '    "y": 1', "  }, // end z", '  "a": 2', "}"].join("\n");
  assert.equal(
    sortJsonKeys(nestedInline, "ascending", "2"),
    ["{", '  "a": 2,', '  "z": {', '    "y": 1', "  } // end z", "}"].join("\n"),
  );
});

test("sortJsonKeys preserves open-line, inner, empty-container, and root comments", () => {
  // Open-line header comment stays on "{"
  const openLine = ["{ // header", '  "b": 1,', '  "a": 2', "}"].join("\n");
  assert.equal(sortJsonKeys(openLine, "ascending", "2"), ["{ // header", '  "a": 2,', '  "b": 1', "}"].join("\n"));

  // Inner comments before closing brace/bracket stay at bottom of container
  const innerComments = [
    "{",
    '  "b": [',
    "    1,",
    "    2",
    "    // end array",
    "  ],",
    '  "a": 1',
    "  // end object",
    "}",
  ].join("\n");
  assert.equal(
    sortJsonKeys(innerComments, "ascending", "2"),
    ["{", '  "a": 1,', '  "b": [', "    1,", "    2", "    // end array", "  ]", "  // end object", "}"].join("\n"),
  );

  // Empty containers with inner comments
  assert.equal(sortJsonKeys("{\n  // todo\n}", "ascending", "2"), "{\n  // todo\n}");
  assert.equal(sortJsonKeys("[\n  /* empty */\n]", "ascending", "2"), "[\n  /* empty */\n]");
  assert.equal(sortJsonKeys("{\n  // todo\n}", "ascending", "minify"), "{}");
  assert.equal(sortJsonKeys("[\n  /* empty */\n]", "ascending", "minify"), "[]");
  assert.equal(sortJsonKeys("{}", "ascending", "2"), "{}");
  assert.equal(sortJsonKeys("[]", "ascending", "2"), "[]");

  // Root leading & trailing comments (plus inline comment on root closing brace)
  const rootComments = [
    "// tsconfig header",
    "/* block header */",
    "{",
    '  "compilerOptions": {',
    '    "target": "ES2022",',
    '    "module": "commonjs"',
    "  },",
    '  "include": ["src"]',
    "} // root inline",
    "// root trailing",
  ].join("\n");
  assert.equal(
    sortJsonKeys(rootComments, "ascending", "2"),
    [
      "// tsconfig header",
      "/* block header */",
      "{",
      '  "compilerOptions": {',
      '    "module": "commonjs",',
      '    "target": "ES2022"',
      "  },",
      '  "include": [',
      '    "src"',
      "  ]",
      "} // root inline",
      "// root trailing",
    ].join("\n"),
  );
});

test("sortJsonKeys preserves trailing commas per container", () => {
  const input = [
    "{",
    '  "z": {',
    '    "b": 2,',
    '    "a": 1',
    "  },",
    '  "m": [',
    "    // first",
    "    2,",
    "    // second",
    "    1,",
    "  ],",
    '  "a": [3, 4],',
    "}",
  ].join("\n");

  const expected = [
    "{",
    '  "a": [',
    "    3,",
    "    4",
    "  ],",
    '  "m": [',
    "    // first",
    "    2,",
    "    // second",
    "    1,",
    "  ],",
    '  "z": {',
    '    "a": 1,',
    '    "b": 2',
    "  },",
    "}",
  ].join("\n");

  assert.equal(sortJsonKeys(input, "ascending", "2"), expected);
});

test("sortJsonKeys handles 4-space indent, multi-line block comments, colon comments, and CRLF", () => {
  const multiline = ["{", "  /*", "   * line 1", "", "   * line 2", "   */", '  "b": 1,', '  "a": 2', "}"].join("\r\n");

  const out4 = sortJsonKeys(multiline, "ascending", "4");
  assert.ok(!out4.includes("\r"), "should normalize CRLF to LF");
  assert.equal(
    out4,
    ["{", '    "a": 2,', "    /*", "     * line 1", "", "     * line 2", "     */", '    "b": 1', "}"].join("\n"),
  );

  // Idempotent on re-sort with same indent
  assert.equal(sortJsonKeys(out4, "ascending", "4"), out4);

  // Rare comments around colon
  const colonComments = ["{", '  "b" /* k */ : /* v */ 1,', '  "a": // val', "    2", "}"].join("\n");
  assert.equal(
    sortJsonKeys(colonComments, "ascending", "2"),
    ["{", '  "a": // val', "    2,", '  "b" /* k */: /* v */ 1', "}"].join("\n"),
  );
});

test("sortJsonKeys minify strips all comments and trailing commas into valid JSON", () => {
  const input = [
    "// top",
    "{ // open",
    "  /* b */",
    '  "b": {',
    '    "y": 1, // y',
    '    "x": 2,',
    "  },",
    '  "a": [',
    "    1, // one",
    "    2,",
    "  ],",
    "  // footer",
    "} // end",
    "/* trailing */",
  ].join("\n");

  const minified = sortJsonKeys(input, "ascending", "minify");
  assert.equal(minified, '{"a":[1,2],"b":{"x":2,"y":1}}');
  assert.deepEqual(JSON.parse(minified), { a: [1, 2], b: { x: 2, y: 1 } });
});

test("sortJsonKeys sorts numeric keys, __proto__, and duplicate keys accurately", () => {
  // Lexicographic order for numeric keys
  assert.equal(
    sortJsonKeys('{"10": 1, "2": 2, "1": 3, "a": 4,}', "ascending", "2"),
    ["{", '  "1": 3,', '  "10": 1,', '  "2": 2,', '  "a": 4,', "}"].join("\n"),
  );
  assert.equal(sortJsonKeys('{"10": 1, "2": 2, "1": 3, "a": 4}', "descending", "minify"), '{"a":4,"2":2,"10":1,"1":3}');

  // __proto__ with comment
  const protoInput = [
    "{",
    '  "b": 1,',
    "  // proto note",
    '  "__proto__": {',
    '    "z": 1,',
    '    "a": 2,',
    "  }",
    "}",
  ].join("\n");
  assert.equal(
    sortJsonKeys(protoInput, "ascending", "2"),
    ["{", "  // proto note", '  "__proto__": {', '    "a": 2,', '    "z": 1,', "  },", '  "b": 1', "}"].join("\n"),
  );

  // Duplicate keys preserve stable relative order and their comments
  const dupInput = ["{", "  // first a", '  "a": 1,', '  "b": 2,', "  // second a", '  "a": 3', "}"].join("\n");
  assert.equal(
    sortJsonKeys(dupInput, "ascending", "2"),
    ["{", "  // first a", '  "a": 1,', "  // second a", '  "a": 3,', '  "b": 2', "}"].join("\n"),
  );
});

test("sortJsonKeys rejects invalid JSONC inputs", () => {
  const invalidInputs = [
    "// only comment",
    "/* only */",
    '{"a": 1} /* unclosed',
    '{"a": "hi',
    "{a: 1}",
    "{'a': 1}",
    '{"a": 1,,}',
    "[1,,]",
    '{,"a": 1}',
    "[,1]",
    '{"a": 1 "b": 2}',
    "[1 2]",
    '{"a" 1}',
    '{"a":}',
    '{"a": 1} {"b": 2}',
    '{"a": 1} extra',
    '{"a": "\\x20"}',
    '{"a": "\\u12"}',
  ];

  for (const bad of invalidInputs) {
    assert.throws(() => sortJsonKeys(bad, "ascending", "2"), /Invalid JSON/i, `Expected Invalid JSON for: ${bad}`);
  }
});

test("sortJsonKeys handles scanner edge cases for escapes, numbers, literals, and block comments", () => {
  const input = [
    "{",
    '  "s": "\\"\\\\\\/\\b\\f\\n\\r\\t\\u0041",',
    '  "n": -0.5e+2,',
    '  "e": 1E-3,',
    '  "b": /* inline */ true,',
    '  "f": false,',
    '  "z": null',
    "}",
  ].join("\n");

  const sorted = sortJsonKeys(input, "ascending", "minify");
  assert.deepEqual(JSON.parse(sorted), {
    b: true,
    e: 0.001,
    f: false,
    n: -50,
    s: '"\\/\b\f\n\r\tA',
    z: null,
  });

  const blockWithNextToken = '{ /* c */"b": 1, "a": 2 }';
  assert.equal(
    sortJsonKeys(blockWithNextToken, "ascending", "2"),
    ["{", '  "a": 2,', "  /* c */", '  "b": 1', "}"].join("\n"),
  );
});

test("sortJsonKeys rejects invalid scanner tokens", () => {
  const invalidTokens = [
    '{"a": /}',
    '{"a": -}',
    '{"a": 1.}',
    '{"a": 1e}',
    '{"a": 1e+}',
    '{"a": 01}',
    '{"a": "\u0001"}',
    '{"a": "line1\nline2"}',
    '{"a": tru}',
    '{"a": 1.2.3}',
  ];

  for (const bad of invalidTokens) {
    assert.throws(() => sortJsonKeys(bad, "ascending", "2"), /Invalid JSON/i, `Expected Invalid JSON for: ${bad}`);
  }
});
