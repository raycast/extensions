const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { runDefinition } = require("../src/lib/execute.ts");
const { countStatsCommand } = require("../src/lib/registry/count/countStats.ts");
const { deduplicateLinesCommand } = require("../src/lib/registry/count/deduplicateLines.ts");
const { sortLinesAtColumnCommand } = require("../src/lib/registry/sort/sortLinesAtColumn.ts");
const { reverseLinesCommand } = require("../src/lib/registry/sort/reverseLines.ts");
const { filterLinesIncludeCommand } = require("../src/lib/registry/filter/filterLinesInclude.ts");
const { extractPatternsCommand } = require("../src/lib/registry/extract/extractPatterns.ts");
const { parseLogsCommand } = require("../src/lib/registry/extract/parseLogs.ts");
const { countStats, findSequenceGaps } = require("../src/lib/transforms/count/stats.ts");
const { parseStackTrace } = require("../src/lib/transforms/logParser.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");

function runCmd(cmd, input, params = {}, settings = DEFAULT_SETTINGS) {
  return runDefinition(cmd, { input, clipboard: "", params, settings });
}

describe("A01: Count & Stats reading time", () => {
  it("computes reading time with default 200 WPM and custom WPM", () => {
    const param = countStatsCommand.parameters.find((p) => p.name === "readingWpm");
    assert.ok(param);
    assert.equal(param.inline, false);
    assert.equal(param.defaultValue, "200");

    const words600 = Array.from({ length: 600 }, (_, i) => `word${i}`).join(" ");
    const defaultRes = runCmd(countStatsCommand, words600, { mode: "summary" });
    assert.match(defaultRes.output, /^Reading time: 3 min \(200 WPM\)$/m);

    const fastRes = runCmd(countStatsCommand, words600, { mode: "summary", readingWpm: "300" });
    assert.match(fastRes.output, /^Reading time: 2 min \(300 WPM\)$/m);

    const emptyCmdRes = runCmd(countStatsCommand, "", { mode: "summary" });
    assert.match(emptyCmdRes.output, /^Reading time: 0 min \(200 WPM\)$/m);

    assert.throws(() => runCmd(countStatsCommand, "hello", { mode: "summary", readingWpm: "0" }), /positive/i);
    assert.throws(() => runCmd(countStatsCommand, "hello", { mode: "summary", readingWpm: "-10" }), /positive/i);
    assert.throws(() => runCmd(countStatsCommand, "hello", { mode: "summary", readingWpm: "150.5" }), /integer/i);

    const directRes = countStats("one two three", { mode: "summary" });
    assert.match(directRes.output, /^Reading time: 1 min \(200 WPM\)$/m);
  });
});

describe("B16: Sequence gap finder", () => {
  it("reports missing ranges and duplicates without enumerating huge gaps", () => {
    assert.ok(countStatsCommand.keywords.includes("gap"));
    assert.ok(countStatsCommand.keywords.includes("missing"));
    assert.ok(countStatsCommand.keywords.includes("sequence"));

    const res = runCmd(countStatsCommand, "101, 102, 105, 105", { mode: "sequenceGaps" });
    assert.match(res.output, /Range: 101–105 \(3 unique, 4 total\)/);
    assert.match(res.output, /Missing \(2\): 103–104/);
    assert.match(res.output, /Duplicates \(1\): 105/);

    const huge = findSequenceGaps("1\n1000000000000\n5\n5\n5");
    assert.match(huge.output, /2–4, 6–999999999999/);
    assert.match(huge.output, /5 \(×3\)/);

    const clean = findSequenceGaps("10 11 12");
    assert.match(clean.output, /Missing: none/);
    assert.match(clean.output, /Duplicates: none/);

    const mixed = findSequenceGaps("1, bad, 3");
    assert.match(mixed.output, /Missing \(1\): 2/);
    assert.match(mixed.warning, /1 non-integer/i);

    const empty = findSequenceGaps("   ");
    assert.equal(empty.output, "No integers found");
  });
});

describe("A02: Deduplicate lines with composite key columns", () => {
  it("deduplicates by multiple columns with CSV and custom delimiters honoring retain policy", () => {
    const keyColsParam = deduplicateLinesCommand.parameters.find((p) => p.name === "keyColumns");
    const delimParam = deduplicateLinesCommand.parameters.find((p) => p.name === "delimiter");
    assert.equal(keyColsParam.inline, false);
    assert.equal(delimParam.inline, false);

    const csv = [
      "a,1,x",
      "a,2,x",
      "a,3,y",
      "b,4,x",
    ].join("\n");

    const keepFirst = runCmd(deduplicateLinesCommand, csv, { mode: "removeAll", keyColumns: "1,3", retain: "first" });
    assert.equal(keepFirst.output, ["a,1,x", "a,3,y", "b,4,x"].join("\n"));

    const keepLast = runCmd(deduplicateLinesCommand, csv, { mode: "removeAll", keyColumns: "1,3", retain: "last" });
    assert.equal(keepLast.output, ["a,2,x", "a,3,y", "b,4,x"].join("\n"));

    const tsv = [
      "alice\teng\t1",
      "alice\teng\t2",
      "alice\tsales\t3",
    ].join("\n");
    const tsvRes = runCmd(deduplicateLinesCommand, tsv, {
      mode: "removeAll",
      keyColumns: "1,2",
      delimiter: "\\t",
      retain: "first",
    });
    assert.equal(tsvRes.output, ["alice\teng\t1", "alice\tsales\t3"].join("\n"));

    // Collision-proof composite keys: ("a,b", "c") !== ("a", "b,c")
    const quoted = ['"a,b",c,1', 'a,"b,c",2'].join("\n");
    const noCollision = runCmd(deduplicateLinesCommand, quoted, { mode: "removeAll", keyColumns: "1,2" });
    assert.equal(noCollision.output, quoted);

    assert.throws(() => runCmd(deduplicateLinesCommand, csv, { keyColumns: "0,1" }), /positive/i);
    assert.throws(() => runCmd(deduplicateLinesCommand, csv, { keyColumns: "1,foo" }), /invalid/i);
    assert.throws(() => runCmd(deduplicateLinesCommand, csv, { keyColumns: "1,5" }), /missing column 5/i);
  });
});

describe("A06: Multi-level column sorting", () => {
  it("sorts by multiple keys with independent types and directions and supports CRLF", () => {
    const sortKeysParam = sortLinesAtColumnCommand.parameters.find((p) => p.name === "sortKeys");
    const delimParam = sortLinesAtColumnCommand.parameters.find((p) => p.name === "delimiter");
    assert.equal(sortKeysParam.inline, false);
    assert.equal(delimParam.inline, false);

    const csv = [
      "b,x,10",
      "a,x,2",
      "a,y,100",
      "a,z,20",
      "b,y,5",
    ].join("\r\n");

    const res = runCmd(sortLinesAtColumnCommand, csv, { sortKeys: "1:text:asc, 3:number:desc" });
    assert.equal(res.output, ["a,y,100", "a,z,20", "a,x,2", "b,x,10", "b,y,5"].join("\r\n"));

    const piped = ["dept|1|v2", "dept|1|v10", "dept|2|v1"].join("\n");
    const pipedRes = runCmd(sortLinesAtColumnCommand, piped, {
      sortKeys: "2:number:asc, 3:natural:asc",
      delimiter: "|",
    });
    assert.equal(pipedRes.output, ["dept|1|v2", "dept|1|v10", "dept|2|v1"].join("\n"));

    // Existing single-column behavior stays intact when sortKeys is absent
    const legacy = runCmd(sortLinesAtColumnCommand, "a3\na1\na2", { column: "2", direction: "ascending" });
    assert.equal(legacy.output, "a1\na2\na3");

    assert.throws(() => runCmd(sortLinesAtColumnCommand, csv, { sortKeys: "0:text:asc" }), /positive/i);
    assert.throws(() => runCmd(sortLinesAtColumnCommand, csv, { sortKeys: "1:bogus:asc" }), /type/i);
    assert.throws(() => runCmd(sortLinesAtColumnCommand, csv, { sortKeys: "1:text:sideways" }), /direction/i);
  });
});

describe("A09: Reverse lines with fixed header and footer", () => {
  it("keeps top N and bottom M lines fixed across all and paragraphs scopes and CRLF", () => {
    const headerParam = reverseLinesCommand.parameters.find((p) => p.name === "fixedHeaderLines");
    const footerParam = reverseLinesCommand.parameters.find((p) => p.name === "fixedFooterLines");
    assert.equal(headerParam.inline, false);
    assert.equal(footerParam.inline, false);
    assert.equal(headerParam.defaultValue, "0");
    assert.equal(footerParam.defaultValue, "0");

    const doc = ["HEADER", "line1", "line2", "line3", "FOOTER"].join("\r\n");
    const res = runCmd(reverseLinesCommand, doc, { fixedHeaderLines: "1", fixedFooterLines: "1" });
    assert.equal(res.output, ["HEADER", "line3", "line2", "line1", "FOOTER"].join("\r\n"));

    const paraDoc = ["TITLE", "a", "b", "", "c", "d", "END"].join("\n");
    const paraRes = runCmd(reverseLinesCommand, paraDoc, {
      scope: "paragraphs",
      fixedHeaderLines: "1",
      fixedFooterLines: "1",
    });
    assert.equal(paraRes.output, ["TITLE", "b", "a", "", "d", "c", "END"].join("\n"));

    // >= length leaves input untouched
    const short = runCmd(reverseLinesCommand, "a\nb", { fixedHeaderLines: "1", fixedFooterLines: "2" });
    assert.equal(short.output, "a\nb");

    // Defaults remain backward compatible
    assert.equal(runCmd(reverseLinesCommand, "a\nb\nc").output, "c\nb\na");

    assert.throws(() => runCmd(reverseLinesCommand, doc, { fixedHeaderLines: "-1" }), /non-negative/i);
    assert.throws(() => runCmd(reverseLinesCommand, doc, { fixedFooterLines: "1.5" }), /integer/i);
  });
});

describe("A29: Filter Lines Include with multiple patterns", () => {
  it("combines multiple patterns with AND/OR logic and context lines", () => {
    const extraParam = filterLinesIncludeCommand.parameters.find((p) => p.name === "extraPatterns");
    const logicParam = filterLinesIncludeCommand.parameters.find((p) => p.name === "matchLogic");
    assert.equal(extraParam.inline, false);
    assert.equal(extraParam.multiline, true);
    assert.equal(logicParam.inline, false);
    assert.equal(logicParam.defaultValue, "all");

    const log = [
      "ctx-before",
      "INFO auth ok",
      "ERROR auth timeout",
      "WARN disk low",
      "ctx-after",
    ].join("\n");

    const andRes = runCmd(filterLinesIncludeCommand, log, {
      filter: "ERROR",
      extraPatterns: "auth\ntimeout",
      matchLogic: "all",
    });
    assert.equal(andRes.output, "ERROR auth timeout");

    const orRes = runCmd(filterLinesIncludeCommand, log, {
      filter: "ERROR",
      extraPatterns: "WARN",
      matchLogic: "any",
      contextBefore: "1",
    });
    assert.equal(orRes.output, ["INFO auth ok", "ERROR auth timeout", "WARN disk low"].join("\n"));

    const regexRes = runCmd(filterLinesIncludeCommand, log, {
      filter: "^(ERROR|WARN)",
      extraPatterns: "auth|disk",
      sourceType: "regex",
      matchLogic: "all",
    });
    assert.equal(regexRes.output, ["ERROR auth timeout", "WARN disk low"].join("\n"));

    assert.throws(
      () => runCmd(filterLinesIncludeCommand, log, { filter: "ok", extraPatterns: "[bad", sourceType: "regex" }),
      /invalid regular expression/i,
    );
  });
});

describe("A26: Extract color codes", () => {
  it("extracts valid hex and CSS color functions and rejects malformed hex", () => {
    assert.ok(extractPatternsCommand.keywords.includes("color"));
    assert.ok(extractPatternsCommand.keywords.includes("hex"));
    assert.ok(extractPatternsCommand.keywords.includes("rgb"));
    assert.ok(extractPatternsCommand.keywords.includes("hsl"));

    const css = [
      "color:#fff; background: #1a2b3c; border: #abcd #11223344;",
      "bad: #12 #12345 #1234567 #ggg url#abc",
      "fill: rgb(255, 0, 128); stroke: rgba(10, 20, 30, 0.5);",
      "accent: hsl(120deg 100% 50% / 50%); alt: hsla(200, 50%, 40%, 0.8);",
      "dup: #fff rgb(255, 0, 128)",
    ].join("\n");

    const all = runCmd(extractPatternsCommand, css, { pattern: "colors", unique: "no" });
    assert.deepEqual(all.output.split("\n"), [
      "#fff",
      "#1a2b3c",
      "#abcd",
      "#11223344",
      "rgb(255, 0, 128)",
      "rgba(10, 20, 30, 0.5)",
      "hsl(120deg 100% 50% / 50%)",
      "hsla(200, 50%, 40%, 0.8)",
      "#fff",
      "rgb(255, 0, 128)",
    ]);

    const uniq = runCmd(extractPatternsCommand, css, { pattern: "colors", unique: "yes" });
    assert.equal(uniq.output.split("\n").length, 8);
  });
});

describe("B10: Parse Logs stack trace mode", () => {
  it("parses JS/Node, Python, Go, Java, and Dart frames, deduplicates, and filters libraries", () => {
    const excludeParam = parseLogsCommand.parameters.find((p) => p.name === "excludeLibraries");
    assert.equal(excludeParam.inline, false);
    assert.equal(excludeParam.defaultValue, "no");
    assert.ok(parseLogsCommand.keywords.includes("stacktrace"));

    const trace = [
      "Error: boom",
      "    at handleRequest (/app/src/server.ts:42:13)",
      "    at handleRequest (/app/src/server.ts:42:13)",
      "    at Layer.handle (/app/node_modules/express/lib/layer.js:95:5)",
      "    at Module._compile (node:internal/modules/cjs/loader:1200:14)",
      '  File "/app/worker.py", line 88, in process_job',
      '  File "/usr/lib/python3.11/json/__init__.py", line 346, in loads',
      "main.run(0xc000123400)",
      "\t/app/cmd/main.go:19 +0x2f",
      "    at com.example.App.main(App.java:25)",
      "    at java.base/java.lang.Thread.run(Thread.java:833)",
      "#0      build (package:myapp/ui.dart:14:7)",
      "#1      _rootRun (dart:async/zone.dart:1391:13)",
    ].join("\n");

    const allFrames = parseStackTrace(trace);
    assert.equal(allFrames.length, 10);

    const appOnlyRes = runCmd(parseLogsCommand, trace, {
      format: "stackTrace",
      excludeLibraries: "yes",
      outputFormat: "lines",
    });
    assert.deepEqual(appOnlyRes.output.split("\n"), [
      "/app/src/server.ts:42:13 (handleRequest)",
      "/app/worker.py:88 (process_job)",
      "/app/cmd/main.go:19 (main.run)",
      "App.java:25 (com.example.App.main)",
      "package:myapp/ui.dart:14:7 (build)",
    ]);

    const jsonRes = runCmd(parseLogsCommand, trace, {
      format: "stackTrace",
      excludeLibraries: "yes",
      outputFormat: "json",
    });
    const parsed = JSON.parse(jsonRes.output);
    assert.equal(parsed.length, 5);
    assert.deepEqual(parsed[0], { file: "/app/src/server.ts", line: 42, column: 13, fn: "handleRequest" });
    assert.deepEqual(parsed[2], { file: "/app/cmd/main.go", line: 19, fn: "main.run" });

    const tableRes = runCmd(parseLogsCommand, trace, {
      format: "stackTrace",
      excludeLibraries: "yes",
      fields: "file,line,fn",
      outputFormat: "table",
    });
    assert.match(tableRes.output, /^\| file \| line \| fn \|$/m);
    assert.match(tableRes.output, /^\| \/app\/worker\.py \| 88 \| process_job \|$/m);
  });
});
