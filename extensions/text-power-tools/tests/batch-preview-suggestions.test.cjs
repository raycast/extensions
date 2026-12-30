const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { ALL_COMMANDS } = require("../src/lib/commands.ts");
const { COMMAND_SAMPLES, getStaticCommandSample } = require("../src/lib/commandSamples.ts");
const { formatInlineChangeHighlight } = require("../src/lib/diff.ts");
const {
  BIDI_CONTROL_REGEX,
  buildCommandPreview,
  formatLineCharStats,
  hasBidiControls,
} = require("../src/lib/preview.ts");
const { getInputSuggestionsWithReasons, suggestTools } = require("../src/lib/suggestions.ts");
const { getInputStats } = require("../src/lib/text.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");

const byId = new Map(ALL_COMMANDS.map((cmd) => [cmd.id, cmd]));

describe("X14: formatInlineChangeHighlight & preview metadata", () => {
  it("highlights short replacements, insertions, and deletions without splitting surrogate pairs", () => {
    const unchanged = formatInlineChangeHighlight("same", "same");
    assert.equal(unchanged.changed, false);
    assert.equal(unchanged.summary, "same");

    const replace = formatInlineChangeHighlight("hello world", "hello_world");
    assert.equal(replace.changed, true);
    assert.equal(replace.before, " ");
    assert.equal(replace.after, "_");
    assert.equal(replace.summary, "hello[- -][+_+]world");

    const insert = formatInlineChangeHighlight("ac", "abc");
    assert.equal(insert.summary, "a[+b+]c");

    const del = formatInlineChangeHighlight("abc", "ac");
    assert.equal(del.summary, "a[-b-]c");

    const emoji = formatInlineChangeHighlight("hi 😀", "hi 😎");
    assert.equal(emoji.changed, true);
    assert.equal(emoji.before, "😀");
    assert.equal(emoji.after, "😎");
    assert.equal(emoji.summary, "hi [-😀-][+😎+]");
    assert.equal(hasBidiControls(emoji.summary), false);
  });

  it("includes input source, effective params, and inline change highlight in preview markdown", () => {
    const sortLines = byId.get("textPowerTools.sortLines");
    const preview = buildCommandPreview({
      command: sortLines,
      input: "b\na",
      clipboard: "",
      inputSourceLabel: "Selection",
      settings: DEFAULT_SETTINGS,
    });
    assert.match(preview.markdown, /\*\*Input:\*\* Selection/);
    assert.match(preview.markdown, /\*\*Parameters \(defaults\):\*\*/);
    assert.match(preview.markdown, /\*\*Inline Change:\*\*/);
    assert.equal(BIDI_CONTROL_REGEX.test(preview.markdown), false);
    assert.equal(BIDI_CONTROL_REGEX.test(preview.result.output), false);
  });
});

describe("X15: prose/code separation and BiDi hygiene", () => {
  it("separates sample input into a fenced block and never injects BiDi control characters", () => {
    const parseUrl = byId.get("textPowerTools.parseUrl");
    const preview = buildCommandPreview({
      command: parseUrl,
      input: "",
      clipboard: "",
      inputSourceLabel: "Empty",
      settings: DEFAULT_SETTINGS,
    });
    assert.match(preview.markdown, /\*\*Sample input:\*\*\n```text\n/);
    assert.equal(hasBidiControls(preview.markdown), false);

    const unicodeNorm = byId.get("textPowerTools.unicodeNormalize");
    const persianPreview = buildCommandPreview({
      command: unicodeNorm,
      input: "مي‌كنم سلام",
      clipboard: "",
      inputSourceLabel: "Selection",
      savedParams: { normalizePersian: "yes" },
      settings: DEFAULT_SETTINGS,
    });
    assert.equal(hasBidiControls(persianPreview.markdown), false);
    assert.equal(hasBidiControls(persianPreview.result.output), false);
    assert.equal(persianPreview.result.output, "می‌کنم سلام");
  });
});

describe("X16: structured preview coverage metadata", () => {
  it("populates shownLines, totalLines, shownChars, totalChars, and coverageLabel when truncated", () => {
    const trimLines = byId.get("textPowerTools.trimLines");
    const longInput = Array.from({ length: 120 }, (_, i) => `line-${i + 1}-${"x".repeat(20)}`).join("\n");
    const preview = buildCommandPreview({
      command: trimLines,
      input: longInput,
      clipboard: "",
      inputSourceLabel: "Selection",
      settings: DEFAULT_SETTINGS,
      maxPreviewInputChars: 500,
      maxPreviewOutputChars: 1000,
    });
    assert.ok(preview.shownLines < preview.totalLines);
    assert.equal(preview.totalLines, 120);
    assert.equal(preview.shownChars, 500);
    assert.equal(preview.totalChars, longInput.length);
    assert.match(preview.coverageLabel, /^Showing \d+ of 120 lines$/);
    assert.ok(preview.markdown.includes(preview.coverageLabel));
    assert.equal(preview.result, undefined);

    const outputTruncated = buildCommandPreview({
      command: trimLines,
      input: "a".repeat(200),
      clipboard: "",
      inputSourceLabel: "Selection",
      settings: DEFAULT_SETTINGS,
      maxPreviewInputChars: 2000,
      maxPreviewOutputChars: 50,
    });
    assert.equal(outputTruncated.shownChars, 50);
    assert.equal(outputTruncated.totalChars, 200);
    assert.equal(outputTruncated.coverageLabel, "Showing 50 of 200 chars");
  });
});

describe("X18: getInputStats CR counting and memoization", () => {
  it("counts standalone CR, CRLF, LF, mixed, and empty inputs accurately and memoizes results", () => {
    assert.deepEqual(getInputStats(""), { lines: 0, chars: 0, utf8Bytes: 0, lineEnding: "none" });
    assert.deepEqual(getInputStats("a\rb\rc"), { lines: 3, chars: 5, utf8Bytes: 5, lineEnding: "CR" });
    assert.deepEqual(getInputStats("a\r\nb\r\nc"), { lines: 3, chars: 7, utf8Bytes: 7, lineEnding: "CRLF" });
    assert.deepEqual(getInputStats("a\nb\nc"), { lines: 3, chars: 5, utf8Bytes: 5, lineEnding: "LF" });
    assert.equal(getInputStats("a\nb\rc").lineEnding, "mixed");
    assert.equal(getInputStats("سلام").utf8Bytes, 8);

    const sample = "cached-line-1\rcached-line-2";
    const first = getInputStats(sample);
    const second = getInputStats(sample);
    assert.equal(first, second);
    assert.equal(formatLineCharStats(sample), "2 lines · 27 chars");
  });
});

describe("X04: getInputSuggestionsWithReasons", () => {
  it("detects tables, logs, Persian text, and invisible characters with clear reasons", () => {
    const csv = "name,role,age\nAlice,dev,30\nBob,ops,28";
    const csvSuggestions = getInputSuggestionsWithReasons(csv);
    assert.ok(csvSuggestions.length > 0 && csvSuggestions.length <= 3);
    assert.equal(csvSuggestions[0].commandId, "textPowerTools.formatContentAsTable");
    assert.equal(csvSuggestions[0].reason, "3 columns detected");

    const tsv = "a\tb\tc\n1\t2\t3";
    const tsvSuggestions = getInputSuggestionsWithReasons(tsv);
    assert.equal(tsvSuggestions[0].reason, "3 columns detected");
    assert.ok(tsvSuggestions.some((s) => s.commandId === "textPowerTools.alignToSeparator"));

    const logs = '{"ts":"2026-01-01","level":"INFO"}\n{"ts":"2026-01-02","level":"ERROR"}';
    const logSuggestions = getInputSuggestionsWithReasons(logs);
    assert.equal(logSuggestions[0].commandId, "textPowerTools.parseLogs");
    assert.match(logSuggestions[0].reason, /logs/i);

    const kvLogs = "ts=1 level=INFO msg=ok\nts=2 level=ERROR msg=fail";
    const kvSuggestions = getInputSuggestionsWithReasons(kvLogs);
    assert.equal(kvSuggestions[0].commandId, "textPowerTools.parseLogs");

    const persian = "سلام دنیا، می‌كنم";
    const persianSuggestions = getInputSuggestionsWithReasons(persian);
    assert.equal(persianSuggestions[0].commandId, "textPowerTools.unicodeNormalize");
    assert.match(persianSuggestions[0].reason, /persian/i);

    const hidden = "hello\u200Bworld";
    const hiddenSuggestions = getInputSuggestionsWithReasons(hidden);
    assert.equal(hiddenSuggestions[0].commandId, "textPowerTools.inspectText");
    assert.match(hiddenSuggestions[0].reason, /invisible/i);

    // Backward compatibility with suggestTools
    const pinned = new Set(["textPowerTools.formatContentAsTable"]);
    assert.deepEqual(
      suggestTools(csv, pinned),
      getInputSuggestionsWithReasons(csv, pinned).map((s) => s.commandId),
    );
  });
});

describe("X13: static command samples", () => {
  it("provides a non-empty static sample subtitle for every registered command", () => {
    assert.equal(ALL_COMMANDS.length, 84);
    for (const cmd of ALL_COMMANDS) {
      const sample = getStaticCommandSample(cmd.id);
      assert.equal(typeof sample, "string", `missing sample for ${cmd.id}`);
      assert.ok(sample.length > 0, `empty sample for ${cmd.id}`);
      assert.equal(hasBidiControls(sample), false, `unexpected BiDi control in sample for ${cmd.id}`);
    }
    assert.equal(COMMAND_SAMPLES["textPowerTools.changeCase"], "helloWorld → hello_world");
    assert.equal(getStaticCommandSample("textPowerTools.doesNotExist"), undefined);
  });
});

describe("B48: outputEstimate preview wiring", () => {
  it("attaches outputEstimate and surfaces warning for large repeat/generator outputs", () => {
    const repeatText = byId.get("textPowerTools.repeatText");
    const preview = buildCommandPreview({
      command: repeatText,
      input: "0123456789abcdef",
      clipboard: "",
      inputSourceLabel: "Selection",
      savedParams: { repeatCount: "5000", separator: "" },
      settings: DEFAULT_SETTINGS,
    });
    assert.ok(preview.outputEstimate);
    assert.equal(preview.outputEstimate.bytes, 80_000);
    assert.ok(preview.outputEstimate.warning);
    assert.match(preview.markdown, /\*\*Estimated Output:\*\*/);
    assert.match(preview.markdown, /> \*\*Output Estimate:\*\*/);
  });
});
