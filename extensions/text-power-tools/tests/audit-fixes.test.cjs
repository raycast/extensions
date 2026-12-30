const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { clearFilterHistoryCommand } = require("../src/lib/registry/filter/clearFilterHistory.ts");
const { filterLinesExcludeCommand } = require("../src/lib/registry/filter/filterLinesExclude.ts");
const { compareTextListsCommand } = require("../src/lib/registry/advanced.ts");
const { buildDirectCommandParams } = require("../src/lib/directRun.ts");
const { describeInputSource, requiresCompareSecondInput } = require("../src/lib/inputSource.ts");

describe("direct command form gating", () => {
  it("opens the form when clear history has no explicit inline choices", () => {
    const result = buildDirectCommandParams(clearFilterHistoryCommand, {});
    assert.equal(result.hasAllRequired, false);
    assert.equal(result.params.scope, "both");
  });

  it("opens the form for exclude filter without a filter argument, but runs when one is supplied", () => {
    const noArgs = buildDirectCommandParams(filterLinesExcludeCommand, {});
    assert.equal(noArgs.hasAllRequired, false);
    assert.equal(noArgs.params.filter, "");

    const withFilter = buildDirectCommandParams(filterLinesExcludeCommand, { filter: "debug" });
    assert.equal(withFilter.hasAllRequired, true);
    assert.equal(withFilter.params.filter, "debug");
  });

  it("keeps existing option-list direct commands opening the form without inline selection", () => {
    const { sortLinesCommand } = require("../src/lib/registry/sort/sortLines.ts");
    assert.equal(buildDirectCommandParams(sortLinesCommand, {}).hasAllRequired, false);
    assert.equal(buildDirectCommandParams(sortLinesCommand, { method: "natural" }).hasAllRequired, true);
  });
});

describe("Phase 5 option coverage for count, sort, and case tools", () => {
  const { runDefinition } = require("../src/lib/execute.ts");
  const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
  const run = (cmd, input, params = {}, settings = DEFAULT_SETTINGS) =>
    runDefinition(cmd, { input, clipboard: "", params, settings });

  it("count tools cover line lengths, keyed dedupe/last, grouped sampling/header, and suspicious positions", () => {
    const {
      countStatsCommand,
      deduplicateLinesCommand,
      keepRandomLinesCommand,
      inspectTextCommand,
    } = require("../src/lib/registry/count.ts");

    assert.equal(
      run(countStatsCommand, "ab\nx\nabcd", { mode: "lineLengths" }).output,
      "Shortest: line 2 (1)\nLongest: line 3 (4)",
    );
    assert.equal(run(countStatsCommand, "", { mode: "lineLengths" }).output, "");

    assert.equal(
      run(deduplicateLinesCommand, "7,A\n7,B\n8,C", {
        mode: "removeAll",
        keyColumn: "1",
        retain: "last",
      }).output,
      "7,B\n8,C",
    );
    assert.equal(
      run(deduplicateLinesCommand, "id,value\n7,A\n7,B\n8,C", {
        mode: "removeAll",
        keyColumn: "1",
        retain: "last",
      }).output,
      "id,value\n7,B\n8,C",
    );

    const sampled = run(keepRandomLinesCommand, "key,val\na,1\na,2\nb,3\nb,4", {
      unit: "integer",
      amount: "1",
      header: "keep",
      groupColumn: "1",
    }).output.split("\n");
    assert.equal(sampled.length, 3);
    assert.equal(sampled[0], "key,val");
    assert.equal(sampled.filter((line) => line.startsWith("a,")).length, 1);
    assert.equal(sampled.filter((line) => line.startsWith("b,")).length, 1);

    const inspect = run(inspectTextCommand, "a\u200bb", { mode: "summary" });
    assert.match(inspect.output, /Zero-Width Space/);
  });

  it("sort tools cover paragraph scope, CSV column, punctuation-preserving words, JSON priority/depth, reverse paragraphs, and fixed shuffle lines", () => {
    const {
      sortLinesCommand,
      sortLinesAtColumnCommand,
      sortLineWordsCommand,
      sortJsonKeysCommand,
      reverseLinesCommand,
      shuffleLinesCommand,
    } = require("../src/lib/registry/sort.ts");

    assert.equal(
      run(sortLinesCommand, "c\na\n\nz\nb", {
        method: "alphabeticalInsensitive",
        direction: "ascending",
        scope: "paragraphs",
      }).output,
      "a\nc\n\nb\nz",
    );

    const csv = 'name,score\n"Smith, Ana",2\nBob,10\nAlice,1';
    const sortedCsv = run(sortLinesAtColumnCommand, csv, {
      csvColumn: "score",
      direction: "ascending",
      sensitivity: "sensitive",
    }).output;
    assert.equal(sortedCsv, 'name,score\nAlice,1\n"Smith, Ana",2\nBob,10');

    assert.equal(
      run(sortLineWordsCommand, "(b a)!", {
        method: "alphabetical",
        direction: "ascending",
        punctuation: "keep",
      }).output,
      "(a b)!",
    );

    const sortedJson = run(
      sortJsonKeysCommand,
      '{"z":1,"name":"x","id":2,"nested":{"b":1,"a":2},"meta":{"name":"m"}}',
      {
        direction: "ascending",
        indent: "2",
        priority: "id,name",
        depth: "1",
      },
    ).output;
    assert.equal(
      sortedJson,
      JSON.stringify({ id: 2, name: "x", meta: { name: "m" }, nested: { b: 1, a: 2 }, z: 1 }, null, 2),
    );

    assert.equal(run(reverseLinesCommand, "a\nb\n\nc\nd", { scope: "paragraphs" }).output, "b\na\n\nd\nc");

    const shuffled = run(shuffleLinesCommand, "first\nmiddle1\nmiddle2\nlast", {
      fixedStart: "1",
      fixedEnd: "1",
    }).output.split("\n");
    assert.equal(shuffled[0], "first");
    assert.equal(shuffled[3], "last");
    assert.deepEqual(shuffled.slice(1, 3).sort(), ["middle1", "middle2"]);
  });

  it("case tools cover title exceptions, selective occurrences, unicode slugify, custom word separators, word reversal, and repeat separators", () => {
    const {
      changeCaseCommand,
      convertCaseToCaseCommand,
      slugifyCommand,
      separateWordsCommand,
      reverseTextCommand,
      repeatTextCommand,
    } = require("../src/lib/registry/case.ts");

    assert.equal(
      run(changeCaseCommand, "iOS API guide", { caseType: "titleCase", exceptions: "iOS, API" }).output,
      "iOS API Guide",
    );

    assert.equal(
      run(convertCaseToCaseCommand, "foo_bar baz_qux foo_bar", {
        fromCase: "snakeCase",
        toCase: "camelCase",
        occurrences: "2",
      }).output,
      "foo_bar bazQux foo_bar",
    );
    assert.equal(
      run(convertCaseToCaseCommand, "foo_bar baz_qux foo_bar", {
        fromCase: "snakeCase",
        toCase: "camelCase",
        occurrences: "1,3",
      }).output,
      "fooBar baz_qux fooBar",
    );
    assert.throws(
      () =>
        run(convertCaseToCaseCommand, "foo_bar", {
          fromCase: "snakeCase",
          toCase: "camelCase",
          occurrences: "0",
        }),
      /positive occurrence/i,
    );

    assert.equal(run(slugifyCommand, "کتاب فارسی", { alphabet: "unicode", separator: "_" }).output, "کتاب_فارسی");
    assert.equal(run(slugifyCommand, "Café & Łódź — 2026!").output, "cafe-lodz-2026");

    assert.equal(
      run(separateWordsCommand, "item2", { separator: "space", customSeparator: "--", digits: "split" }).output,
      "item--2",
    );
    assert.equal(run(separateWordsCommand, "item2", { digits: "split" }).output, "item 2");
    assert.equal(run(separateWordsCommand, "item2").output, "item2");
    assert.equal(run(separateWordsCommand, "item2", { digits: "keep" }).output, "item2");

    assert.equal(run(reverseTextCommand, "سلام دنیا", { unit: "words" }).output, "دنیا سلام");
    assert.equal(run(reverseTextCommand, "ab cd").output, "dc ba");

    assert.equal(run(repeatTextCommand, "a", { repeatCount: "3", separator: "," }).output, "a,a,a");
    assert.equal(run(repeatTextCommand, "a", { repeatCount: "3" }).output, "aaa");
  });
});

describe("missing phase 5 parameter tests", () => {
  const { runDefinition } = require("../src/lib/execute.ts");
  const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
  const run = (cmd, input, params = {}, settings = DEFAULT_SETTINGS) =>
    runDefinition(cmd, { input, clipboard: "", params, settings });

  it("Generate IDs applies prefix and separator to every generated ID", () => {
    const { generateIdsCommand } = require("../src/lib/registry/generate.ts");
    const lines = run(generateIdsCommand, "", {
      type: "uuidV4",
      count: "3",
      prefix: "id-",
      separator: " | ",
    }).output.split(" | ");
    assert.equal(lines.length, 3);
    for (const line of lines) {
      assert.match(line, /^id-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    assert.equal(
      run(generateIdsCommand, "", { type: "nanoid", count: "2", prefix: "p_", separator: "\n" })
        .output.split("\n")
        .every((line) => line.startsWith("p_")),
      true,
    );
  });

  it("Generate Random String excludes requested characters and rejects an empty alphabet", () => {
    const { generateRandomStringCommand } = require("../src/lib/registry/generate.ts");
    const lines = run(generateRandomStringCommand, "", {
      charset: "alphanumeric",
      minLength: "16",
      count: "30",
      exclude: "0O1l",
    }).output.split("\n");
    assert.equal(lines.length, 30);
    assert.ok(lines.every((line) => /^[A-Za-z0-9]{16}$/.test(line)));
    assert.ok(lines.every((line) => !/[0O1l]/.test(line)));
    assert.throws(
      () =>
        run(generateRandomStringCommand, "", {
          charset: "decimal",
          minLength: "4",
          exclude: "0123456789",
        }),
      /remove every available character/i,
    );
  });

  it("buildCommandPreview blocks accidental clipboard self-comparison when flagged", () => {
    const { buildCommandPreview } = require("../src/lib/preview.ts");
    const preview = buildCommandPreview({
      command: compareTextListsCommand,
      input: "A\nB",
      clipboard: "A\nB",
      inputSourceLabel: "Clipboard",
      secondInputRequired: true,
      settings: DEFAULT_SETTINGS,
    });
    assert.equal(preview.canQuickRun, false);
    assert.equal(preview.result, undefined);
    assert.match(preview.markdown, /Second input required/i);
  });

  it("buildCommandPreview marks valid JSON above 2,000 chars as preview-limited", () => {
    const { buildCommandPreview } = require("../src/lib/preview.ts");
    const { prettifyMinifyCommand } = require("../src/lib/registry/prettify.ts");
    const payload = JSON.stringify({
      items: Array.from({ length: 180 }, (_, i) => ({ index: i, label: `item-${i}`, active: i % 2 === 0 })),
    });
    assert.ok(payload.length > 2000);
    const preview = buildCommandPreview({
      command: prettifyMinifyCommand,
      input: payload,
      clipboard: "",
      inputSourceLabel: "Selection",
      settings: DEFAULT_SETTINGS,
    });
    assert.equal(preview.result, undefined);
    assert.equal(preview.canQuickRun, false);
    assert.match(preview.markdown, /Preview limited/i);
    assert.doesNotMatch(preview.markdown, /Invalid JSON/i);

    const small = buildCommandPreview({
      command: prettifyMinifyCommand,
      input: '{"a":1}',
      clipboard: "",
      inputSourceLabel: "Selection",
      settings: DEFAULT_SETTINGS,
    });
    assert.ok(small.result);
    assert.match(small.markdown, /\{\n  "a": 1\n\}/);
  });
});

describe("pipeline partial history step ids", () => {
  it("records only steps 1..index+1", () => {
    const { getPipelineStepIds } = require("../src/lib/pipelines.ts");
    const steps = [{ commandId: "a" }, { commandId: "b" }, { commandId: "c" }, { commandId: "d" }];
    assert.deepEqual(getPipelineStepIds(steps), ["a", "b", "c", "d"]);
    assert.deepEqual(getPipelineStepIds(steps, 0), ["a"]);
    assert.deepEqual(getPipelineStepIds(steps, 2), ["a", "b", "c"]);
    assert.deepEqual(getPipelineStepIds(steps, -1), []);
    assert.deepEqual(getPipelineStepIds(steps, 99), ["a", "b", "c", "d"]);
  });
});

describe("centralized shortcuts and availability", () => {
  it("defines shared macOS/Windows shortcuts centrally and keeps availability rules consistent", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const shortcutsPath = path.join(__dirname, "../src/components/shortcuts.ts");
    const source = fs.readFileSync(shortcutsPath, "utf8");
    const expectedNames = [
      "viewShortcut",
      "pasteShortcut",
      "configureShortcut",
      "useAsInputShortcut",
      "togglePreviewShortcut",
      "toggleDiffShortcut",
      "resetShortcut",
      "resetOptionListShortcut",
      "undoChainShortcut",
      "repeatLastShortcut",
      "favoriteShortcut",
      "recentOutputsShortcut",
      "syntaxHighlightShortcut",
      "editPipelineShortcut",
      "duplicatePipelineShortcut",
    ];
    for (const name of expectedNames) {
      assert.match(source, new RegExp(`export const ${name}: Keyboard\\.Shortcut`));
    }
    assert.equal((source.match(/macOS:/g) ?? []).length, (source.match(/Windows:/g) ?? []).length);

    const componentsDir = path.join(__dirname, "../src/components");
    for (const file of fs.readdirSync(componentsDir).filter((name) => name.endsWith(".tsx") || name.endsWith(".ts"))) {
      if (file === "shortcuts.ts") continue;
      const content = fs.readFileSync(path.join(componentsDir, file), "utf8");
      assert.equal(/shortcut=\{\{/.test(content), false, `${file} has inline shortcut object`);
      assert.equal(/macOS:\s*\{/.test(content), false, `${file} repeats platform shortcut data`);
    }

    const { getShortcutAvailability } = require("../src/components/shortcuts.ts");
    assert.equal(getShortcutAvailability({ requiresSigningKey: true }).canPaste, false);
    assert.equal(getShortcutAvailability({ missingRequired: true }).canPaste, false);
    assert.equal(getShortcutAvailability({ copyOnly: true }).canPaste, false);
    assert.equal(getShortcutAvailability({ copyTarget: true }).canPaste, false);
    assert.equal(getShortcutAvailability({ isTransform: true, hasInput: false }).canPaste, false);
    assert.equal(getShortcutAvailability({ copyOnly: true }).canPreview, false);
    assert.equal(getShortcutAvailability({ copyOnly: true }).canCopy, true);
    assert.equal(getShortcutAvailability().canPaste, true);
  });
});

describe("input source and compare safety", () => {
  it("describes selection, clipboard fallback, clipboard and custom sources", () => {
    assert.equal(describeInputSource("selection", "selection"), "Selection");
    assert.equal(describeInputSource("selection", "clipboard"), "Clipboard");
    assert.equal(describeInputSource("clipboard", "clipboard"), "Clipboard");
    assert.equal(describeInputSource("custom", "selection"), "Custom");
    assert.equal(describeInputSource("selection", "empty"), "Empty");
  });

  it("blocks accidental clipboard self-comparison unless a second input is explicit", () => {
    const id = compareTextListsCommand.id;
    assert.equal(requiresCompareSecondInput(id, {}, "clipboard", "clipboard"), true);
    assert.equal(requiresCompareSecondInput(id, { secondInput: "" }, "clipboard", "clipboard"), true);
    assert.equal(requiresCompareSecondInput(id, {}, "selection", "clipboard"), true);
    assert.equal(requiresCompareSecondInput(id, {}, "selection", "empty"), true);
    assert.equal(requiresCompareSecondInput(id, {}, "selection", "selection"), false);
    assert.equal(requiresCompareSecondInput(id, {}, "custom", "selection"), false);
    assert.equal(requiresCompareSecondInput(id, { secondInput: "B" }, "clipboard", "clipboard"), false);
    assert.equal(requiresCompareSecondInput("textPowerTools.sortLines", {}, "clipboard", "clipboard"), false);
  });
});
