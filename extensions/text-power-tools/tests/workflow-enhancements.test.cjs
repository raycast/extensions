const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { ALL_COMMANDS } = require("../src/lib/commands.ts");
const {
  filterPersistableParams,
  getDefaultParams,
  parseSavedCommandParamsMap,
  resolveEffectiveParams,
} = require("../src/lib/stickyParams.ts");
const {
  buildCommandPreview,
  formatLineCharStats,
  formatParamSummary,
  getSmartSampleInput,
} = require("../src/lib/preview.ts");
const {
  MAX_HISTORY_FIELD_BYTES,
  MAX_OUTPUT_HISTORY_ITEMS,
  buildOutputHistoryEntry,
  evaluateOutputHistoryEntry,
  formatRelativeTimestamp,
  parseOutputHistory,
  prependOutputHistory,
} = require("../src/lib/outputHistory.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");

const byId = new Map(ALL_COMMANDS.map((c) => [c.id, c]));

describe("stickyParams", () => {
  it("excludes persist: false parameters like jwt.secret and setTextSlot.content", () => {
    const jwt = byId.get("textPowerTools.jwt");
    const filteredJwt = filterPersistableParams(jwt, {
      direction: "encodeHS256",
      secret: "super-secret",
      extra: "ignored",
    });
    assert.deepEqual(filteredJwt, { direction: "encodeHS256" });

    const setSlot = byId.get("textPowerTools.setTextSlot");
    const filteredSlot = filterPersistableParams(setSlot, { slot: "3", content: "private note" });
    assert.deepEqual(filteredSlot, { slot: "3" });
  });

  it("drops invalid select values when filtering and resolving", () => {
    const sortLines = byId.get("textPowerTools.sortLines");
    const filtered = filterPersistableParams(sortLines, { method: "nonexistent", direction: "descending" });
    assert.deepEqual(filtered, { direction: "descending" });

    const resolved = resolveEffectiveParams(sortLines, { method: "nonexistent", direction: "descending" });
    assert.equal(resolved.params.method, sortLines.parameters[0].defaultValue);
    assert.equal(resolved.params.direction, "descending");
    assert.equal(resolved.usedSaved, true);
    assert.deepEqual(resolved.missingRequired, []);
  });

  it("lets overrides win over saved params and preserves optional empty strings", () => {
    const findReplace = byId.get("textPowerTools.findReplace");
    const resolved = resolveEffectiveParams(
      findReplace,
      { find: "foo", replace: "", mode: "regex" },
      { mode: "literal" },
    );
    assert.equal(resolved.params.find, "foo");
    assert.equal(resolved.params.replace, "");
    assert.equal(resolved.params.mode, "literal");
    assert.equal(resolved.usedSaved, true);
    assert.deepEqual(resolved.missingRequired, []);
  });

  it("reports missing required parameters and computes defaults", () => {
    const findReplace = byId.get("textPowerTools.findReplace");
    const defaults = getDefaultParams(findReplace);
    assert.equal(defaults.find, "");
    assert.equal(defaults.mode, "literal");

    const resolved = resolveEffectiveParams(findReplace, undefined);
    assert.equal(resolved.usedSaved, false);
    assert.ok(resolved.missingRequired.length > 0);
  });

  it("safely parses saved command params JSON", () => {
    assert.deepEqual(parseSavedCommandParamsMap(undefined), {});
    assert.deepEqual(parseSavedCommandParamsMap("{bad json"), {});
    assert.deepEqual(parseSavedCommandParamsMap("[]"), {});
    const parsed = parseSavedCommandParamsMap(
      JSON.stringify({
        "textPowerTools.sortLines": { method: "natural", bad: 123 },
        invalidEntry: "nope",
      }),
    );
    assert.deepEqual(parsed, { "textPowerTools.sortLines": { method: "natural" } });
  });
});

describe("preview helpers", () => {
  it("formats line and char stats", () => {
    assert.equal(formatLineCharStats(""), "Empty");
    assert.equal(formatLineCharStats("hello"), "1 line · 5 chars");
    assert.equal(formatLineCharStats("a\nb\nc"), "3 lines · 5 chars");
  });

  it("provides smart samples for key commands", () => {
    const color = byId.get("textPowerTools.convertColor");
    assert.equal(getSmartSampleInput(color, "rgb"), "#3b82f6");
    const humanize = byId.get("textPowerTools.humanize");
    assert.equal(getSmartSampleInput(humanize, "cron"), "*/15 9-17 * * 1-5");
  });

  it("previews parametric commands using saved sticky params and allows quick run", () => {
    const sortLines = byId.get("textPowerTools.sortLines");
    const preview = buildCommandPreview({
      command: sortLines,
      input: "b\na\nc",
      clipboard: "",
      inputSourceLabel: "Selection",
      savedParams: { method: "alphabeticalInsensitive", direction: "descending" },
      settings: DEFAULT_SETTINGS,
    });
    assert.equal(preview.canQuickRun, true);
    assert.equal(preview.usedSample, false);
    assert.ok(preview.markdown.includes("Selection (3 lines · 5 chars)"));
    assert.ok(preview.markdown.includes("last used"));
    assert.ok(preview.markdown.includes("c\nb\na"));
  });

  it("uses smart sample when input is empty and disables quick run for transforms", () => {
    const sortLines = byId.get("textPowerTools.sortLines");
    const preview = buildCommandPreview({
      command: sortLines,
      input: "",
      clipboard: "",
      inputSourceLabel: "Empty",
      settings: DEFAULT_SETTINGS,
    });
    assert.equal(preview.usedSample, true);
    assert.equal(preview.canQuickRun, false);
    assert.ok(preview.markdown.includes("Sample input"));
  });

  it("allows quick run for generator commands with defaults", () => {
    const genIds = byId.get("textPowerTools.generateIds");
    const preview = buildCommandPreview({
      command: genIds,
      input: "",
      clipboard: "",
      inputSourceLabel: "Empty",
      settings: DEFAULT_SETTINGS,
    });
    assert.equal(preview.canQuickRun, true);
    assert.ok(preview.markdown.includes("defaults"));
  });

  it("shows missing required parameters prompt without running", () => {
    const findReplace = byId.get("textPowerTools.findReplace");
    const preview = buildCommandPreview({
      command: findReplace,
      input: "hello world",
      clipboard: "",
      inputSourceLabel: "Selection",
      settings: DEFAULT_SETTINGS,
    });
    assert.equal(preview.canQuickRun, false);
    assert.ok(preview.markdown.includes("Needs parameters"));
    assert.ok(preview.markdown.includes("hello world"));
  });

  it("skips persist: false parameters in formatParamSummary", () => {
    const jwt = byId.get("textPowerTools.jwt");
    const summary = formatParamSummary(jwt, { direction: "encodeHS256", secret: "topsecret" });
    assert.ok(summary.includes("Encode (HS256)"));
    assert.ok(!summary.includes("topsecret"));
  });
});

describe("outputHistory", () => {
  it("skips sensitive commands, sideEffectOnly, and slot/clearHistory kinds", () => {
    assert.equal(
      buildOutputHistoryEntry({
        commandId: "textPowerTools.jwt",
        commandTitle: "JWT",
        kind: "transform",
        output: "abc.def.ghi",
        input: "secret",
      }),
      null,
    );
    assert.equal(
      buildOutputHistoryEntry({
        commandId: "textPowerTools.generateRandomString",
        commandTitle: "Random String",
        kind: "generate",
        output: "p@ssw0rd",
      }),
      null,
    );
    assert.equal(
      buildOutputHistoryEntry({
        commandId: "textPowerTools.clearFilterHistory",
        commandTitle: "Clear",
        kind: "clearHistory",
        output: "",
      }),
      null,
    );
    assert.equal(
      buildOutputHistoryEntry({
        commandId: "textPowerTools.pasteTextSlot",
        commandTitle: "Paste Slot",
        kind: "pasteSlot",
        output: "snippet",
      }),
      null,
    );
    assert.equal(
      buildOutputHistoryEntry({
        commandId: "textPowerTools.sortLines",
        commandTitle: "Sort",
        kind: "transform",
        output: "a",
        sideEffectOnly: true,
      }),
      null,
    );
  });

  it("skips redactObfuscate completely and enforces 50 KB byte caps", () => {
    const redacted = buildOutputHistoryEntry({
      commandId: "textPowerTools.redactObfuscate",
      commandTitle: "Redact",
      kind: "transform",
      output: "hello [REDACTED]",
      input: "hello user@example.com",
    });
    assert.equal(redacted, null);

    const huge = "x".repeat(MAX_HISTORY_FIELD_BYTES + 1);
    assert.equal(
      buildOutputHistoryEntry({
        commandId: "textPowerTools.sortLines",
        commandTitle: "Sort",
        kind: "transform",
        output: huge,
        input: "small",
      }),
      null,
    );
    const hugeInputEntry = buildOutputHistoryEntry({
      commandId: "textPowerTools.sortLines",
      commandTitle: "Sort",
      kind: "transform",
      output: "small",
      input: huge,
    });
    assert.ok(hugeInputEntry);
    assert.equal(hugeInputEntry.input, undefined);
  });

  it("evaluateOutputHistoryEntry reports exact UTF-8 byte boundary (51,200 vs 51,201), multibyte Persian, and reasons", () => {
    const exactBytes = "a".repeat(MAX_HISTORY_FIELD_BYTES);
    const overBytes = "a".repeat(MAX_HISTORY_FIELD_BYTES + 1);
    assert.equal(MAX_HISTORY_FIELD_BYTES, 51_200);

    // Multibyte Persian: each char is 2 UTF-8 bytes
    const persianExact = "س".repeat(MAX_HISTORY_FIELD_BYTES / 2);
    const persianOver = persianExact + "ب";
    assert.equal(Buffer.byteLength(persianExact, "utf8"), 51_200);
    assert.equal(Buffer.byteLength(persianOver, "utf8"), 51_202);

    const bothExact = evaluateOutputHistoryEntry({
      commandId: "textPowerTools.sortLines",
      commandTitle: "Sort",
      kind: "transform",
      input: exactBytes,
      output: persianExact,
    });
    assert.equal(bothExact.status, "saved_both");
    assert.ok(bothExact.entry);
    assert.equal(bothExact.entry.input, exactBytes);
    assert.equal(bothExact.entry.output, persianExact);
    assert.equal("status" in bothExact.entry, false);

    const inputOver = evaluateOutputHistoryEntry({
      commandId: "textPowerTools.sortLines",
      commandTitle: "Sort",
      kind: "transform",
      input: overBytes,
      output: "small",
    });
    assert.equal(inputOver.status, "saved_output_only");
    assert.equal(inputOver.inputOmittedReason, "input_too_large");
    assert.equal(inputOver.entry.input, undefined);

    const persianInputOver = evaluateOutputHistoryEntry({
      commandId: "textPowerTools.sortLines",
      commandTitle: "Sort",
      kind: "transform",
      input: persianOver,
      output: "small",
    });
    assert.equal(persianInputOver.status, "saved_output_only");
    assert.equal(persianInputOver.inputOmittedReason, "input_too_large");

    const outputOver = evaluateOutputHistoryEntry({
      commandId: "textPowerTools.sortLines",
      commandTitle: "Sort",
      kind: "transform",
      input: "small",
      output: overBytes,
    });
    assert.equal(outputOver.status, "output_too_large");
    assert.equal(outputOver.entry, null);

    const persianOutputOver = evaluateOutputHistoryEntry({
      commandId: "textPowerTools.sortLines",
      commandTitle: "Sort",
      kind: "transform",
      input: "small",
      output: persianOver,
    });
    assert.equal(persianOutputOver.status, "output_too_large");
    assert.equal(persianOutputOver.entry, null);

    const gen = evaluateOutputHistoryEntry({
      commandId: "textPowerTools.generateIds",
      commandTitle: "Generate IDs",
      kind: "generate",
      input: "ignored",
      output: "id-1",
    });
    assert.equal(gen.status, "saved_output_only");
    assert.equal(gen.inputOmittedReason, "generator");
    assert.equal(gen.entry.input, undefined);

    const priv = evaluateOutputHistoryEntry({
      commandId: "textPowerTools.sortLines",
      commandTitle: "Sort",
      kind: "transform",
      input: "x",
      output: "y",
      stepIds: ["textPowerTools.jwt"],
    });
    assert.equal(priv.status, "private");
    assert.equal(priv.entry, null);

    const disabled = evaluateOutputHistoryEntry({
      commandId: "textPowerTools.sortLines",
      commandTitle: "Sort",
      kind: "transform",
      input: "x",
      output: "y",
      enabled: false,
    });
    assert.equal(disabled.status, "disabled");
    assert.equal(disabled.entry, null);

    const notRecordable = evaluateOutputHistoryEntry({
      commandId: "textPowerTools.setTextSlot",
      commandTitle: "Set Slot",
      kind: "setSlot",
      output: "val",
    });
    assert.equal(notRecordable.status, "not_recordable");
    assert.equal(notRecordable.entry, null);
  });

  it("dedupes consecutive identical entries and caps at 25 items", () => {
    const e1 = buildOutputHistoryEntry({
      commandId: "textPowerTools.slugify",
      commandTitle: "Slugify",
      kind: "transform",
      output: "hello-world",
      input: "Hello World",
      nowMs: 1000,
      id: "e1",
    });
    const e2 = buildOutputHistoryEntry({
      commandId: "textPowerTools.slugify",
      commandTitle: "Slugify",
      kind: "transform",
      output: "hello-world",
      input: "Hello World",
      nowMs: 2000,
      id: "e2",
    });
    const deduped = prependOutputHistory([e1], e2);
    assert.equal(deduped.length, 1);
    assert.equal(deduped[0].id, "e2");

    let list = [];
    for (let i = 0; i < MAX_OUTPUT_HISTORY_ITEMS + 5; i++) {
      list = prependOutputHistory(
        list,
        buildOutputHistoryEntry({
          commandId: "textPowerTools.slugify",
          commandTitle: "Slugify",
          kind: "transform",
          output: `out-${i}`,
          input: `in-${i}`,
          nowMs: 3000 + i,
          id: `id-${i}`,
        }),
      );
    }
    assert.equal(list.length, MAX_OUTPUT_HISTORY_ITEMS);
    assert.equal(list[0].output, `out-${MAX_OUTPUT_HISTORY_ITEMS + 4}`);
  });

  it("parses history safely and formats relative timestamps", () => {
    assert.deepEqual(parseOutputHistory(undefined), []);
    assert.deepEqual(parseOutputHistory("not-json"), []);
    const parsed = parseOutputHistory(
      JSON.stringify([
        { id: "1", commandId: "a", commandTitle: "A", timestamp: 100, output: "hi" },
        { id: "", commandId: "b", commandTitle: "B", timestamp: 100, output: "bad" },
      ]),
    );
    assert.equal(parsed.length, 1);

    const now = 10_000_000;
    assert.equal(formatRelativeTimestamp(now - 5_000, now), "Just now");
    assert.equal(formatRelativeTimestamp(now - 5 * 60_000, now), "5m ago");
    assert.equal(formatRelativeTimestamp(now - 3 * 3_600_000, now), "3h ago");
    assert.equal(formatRelativeTimestamp(now - 30 * 3_600_000, now), "Yesterday");
  });
});

describe("local suggestions", () => {
  const { suggestTools } = require("../src/lib/suggestions.ts");
  it("limits valid commands, skips pins and rejects ambiguous inputs", () => {
    const pins = new Set(["textPowerTools.sortJsonKeys"]);
    for (const input of [
      '{"a":1}',
      "a\nb",
      "https://example.test/a",
      "#ffffff",
      "rgb(255, 0, 0)",
      "hsl(120, 100%, 50%)",
      "1700000000",
      "2024-01-15",
      "2024-02-20T10:30:00Z",
    ]) {
      const ids = suggestTools(input, pins);
      assert.ok(ids.length > 0 && ids.length <= 3);
      assert.ok(ids.every((id) => !pins.has(id) && ALL_COMMANDS.some((cmd) => cmd.id === id)));
    }
    for (const color of ["rgb(255, 0, 0)", "rgba(0, 0, 0, 0.5)", "hsl(120, 100%, 50%)", "hsla(120, 100%, 50%, 0.5)"]) {
      assert.ok(suggestTools(color, new Set()).includes("textPowerTools.convertColor"), color);
    }
    for (const date of ["2024-01-15", "2024-02-20T10:30:00Z", "2024-01-15T10:30:00.123+03:30"]) {
      const ids = suggestTools(date, new Set());
      assert.ok(ids.includes("textPowerTools.convertDateTime"), date);
      assert.ok(ids.includes("textPowerTools.relativeTime"), date);
    }
    for (const input of ["", "hello", "{not valid", "123"]) assert.deepEqual(suggestTools(input, pins), []);
  });
});
