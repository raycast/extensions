const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { runDefinition } = require("../src/lib/execute.ts");
const { extractInformationCommand } = require("../src/lib/registry/extract/extractInformation.ts");
const { sortLineWordsCommand } = require("../src/lib/registry/sort/sortLineWords.ts");
const { extractInformation } = require("../src/lib/transforms/extract.ts");
const { sortLineWords } = require("../src/lib/transforms/sort/basic.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");

function runCmd(cmd, input, params = {}, settings = DEFAULT_SETTINGS) {
  return runDefinition(cmd, { input, clipboard: "", params, settings });
}

describe("A25: Extract Info namedGroupsFormat", () => {
  it("formats named capture groups as CSV, TSV, and Markdown with proper escaping", () => {
    const param = extractInformationCommand.parameters.find((p) => p.name === "namedGroupsFormat");
    assert.ok(param);
    assert.equal(param.inline, false);
    assert.equal(param.defaultValue, "off");

    const input = 'user="Doe, John" role=admin|ops\nuser="Alice" role=dev';
    const filter = 'user="(?<name>[^"]+)" role=(?<role>\\S+)';

    const csv = runCmd(extractInformationCommand, input, {
      filter,
      replacement: "",
      namedGroupsFormat: "csv",
    });
    assert.equal(csv.output, 'name,role\n"Doe, John",admin|ops\nAlice,dev');
    assert.equal(csv.message, "Extracted 2 item(s)");

    const tsv = runCmd(extractInformationCommand, input, {
      filter,
      replacement: "",
      namedGroupsFormat: "tsv",
    });
    assert.equal(tsv.output, "name\trole\nDoe, John\tadmin|ops\nAlice\tdev");

    const md = runCmd(extractInformationCommand, input, {
      filter,
      replacement: "",
      namedGroupsFormat: "markdown",
    });
    assert.equal(
      md.output,
      [
        "| name | role |",
        "| --- | --- |",
        "| Doe, John | admin\\|ops |",
        "| Alice | dev |",
      ].join("\n"),
    );

    // Multiple matches on a single line produce one row per match
    const multi = extractInformation("id=1 name=a; id=2 name=b", "id=(?<id>\\d+) name=(?<name>\\w+)", "", DEFAULT_SETTINGS, {
      namedGroupsFormat: "csv",
    });
    assert.equal(multi.output, "id,name\n1,a\n2,b");

    // includePosition prepends 1-based line:col column
    const withPos = extractInformation("skip\n  id=7 name=z", "id=(?<id>\\d+) name=(?<name>\\w+)", "", DEFAULT_SETTINGS, {
      namedGroupsFormat: "csv",
      includePosition: true,
    });
    assert.equal(withPos.output, "position,id,name\n2:3,7,z");

    // Quotes in CSV cell are doubled
    const quoted = extractInformation('v=a"b', 'v=(?<val>.+)', "", DEFAULT_SETTINGS, { namedGroupsFormat: "csv" });
    assert.equal(quoted.output, 'val\n"a""b"');

    // No matches returns empty cleanly
    const none = extractInformation("nothing here", "id=(?<id>\\d+)", "", DEFAULT_SETTINGS, { namedGroupsFormat: "csv" });
    assert.equal(none.output, "");

    // Unnamed regex throws clear error when matches exist
    assert.throws(
      () => extractInformation("id=42", "id=(\\d+)", "", DEFAULT_SETTINGS, { namedGroupsFormat: "csv" }),
      /named capture group/i,
    );

    // Default "off" preserves existing replacement behavior
    const offRes = runCmd(extractInformationCommand, "id=42", { filter: "id=(\\d+)", replacement: "#$1" });
    assert.equal(offRes.output, "#42");
  });
});

describe("SORT-WORDS-EXTRA: lastChar and shuffle", () => {
  it("sorts words by last grapheme ascending and descending, including Unicode/emoji", () => {
    const asc = runCmd(sortLineWordsCommand, "zebra dog cat apple", {
      method: "lastChar",
      direction: "ascending",
    });
    assert.equal(asc.output, "zebra apple dog cat");

    const desc = runCmd(sortLineWordsCommand, "zebra dog cat apple", {
      method: "lastChar",
      direction: "descending",
    });
    assert.equal(desc.output, "cat dog apple zebra");

    // Custom separator + keep outer punctuation
    const sep = runCmd(sortLineWordsCommand, "(cb, ba, ad)!", {
      method: "lastChar",
      direction: "ascending",
      separator: ",",
      punctuation: "keep",
    });
    assert.equal(sep.output, "(ba,cb,ad)!");

    // Grapheme-aware last char with emoji / combining mark
    const uni = sortLineWords("b👨‍👩‍👧‍👦 a1", "lastChar", "ascending");
    assert.equal(uni.split(" ").length, 2);
  });

  it("shuffles words per line preserving the exact multiset of tokens", () => {
    const input = "alpha beta gamma delta\none two three four";
    const res = runCmd(sortLineWordsCommand, input, { method: "shuffle" });
    const outLines = res.output.split("\n");
    assert.equal(outLines.length, 2);
    assert.deepEqual(outLines[0].split(" ").sort(), ["alpha", "beta", "delta", "gamma"]);
    assert.deepEqual(outLines[1].split(" ").sort(), ["four", "one", "three", "two"]);

    assert.equal(sortLineWords("   ", "shuffle", "ascending"), "");
    assert.equal(sortLineWords("", "shuffle", "ascending", ","), "");
  });
});
