const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const { ALL_COMMANDS, COMMAND_SECTIONS } = require("../src/lib/commands.ts");
const {
  buildUnifiedSearchSections,
  deduplicateCommandsForSearch,
  getPinSlotBadge,
  normalizeCommandSections,
} = require("../src/lib/commandSections.ts");
const { STATUS_INDICATORS, formatStatusBadgeText } = require("../src/lib/icons.ts");
const { getStaticCommandSample } = require("../src/lib/commandSamples.ts");
const { getInputSuggestionsWithReasons } = require("../src/lib/suggestions.ts");
const { getInputStats } = require("../src/lib/text.ts");
const { formatInlineChangeHighlight } = require("../src/lib/diff.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");

function loadTsxExports(relPath) {
  const filename = path.resolve(__dirname, "..", relPath);
  const source = fs.readFileSync(filename, "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const origRequire = mod.require.bind(mod);
  mod.require = (request) => {
    if (request === "react" || request === "react/jsx-runtime") {
      return { jsx: () => null, jsxs: () => null, Fragment: "Fragment" };
    }
    if (request === "@raycast/api") {
      return {
        Action: Object.assign(() => null, { Style: { Destructive: "destructive" } }),
        ActionPanel: Object.assign(() => null, { Section: () => null, Submenu: () => null }),
        Alert: { ActionStyle: { Default: "default", Destructive: "destructive", Cancel: "cancel" } },
        Clipboard: { copy: async () => {}, paste: async () => {} },
        Detail: Object.assign(() => null, { Metadata: { Label: () => null, Separator: () => null } }),
        Form: Object.assign(() => null, {
          Description: () => null,
          TextField: () => null,
          TextArea: () => null,
          Dropdown: Object.assign(() => null, { Item: () => null }),
        }),
        Icon: new Proxy({}, { get: (_, k) => String(k) }),
        Keyboard: { Shortcut: { Common: {} } },
        Toast: { Style: { Success: "success", Failure: "failure" } },
        showToast: async () => {},
        useNavigation: () => ({ push() {}, pop() {} }),
      };
    }
    if (request === "@raycast/utils") {
      return { showFailureToast: async () => {} };
    }
    if (request === "./settings" || request === "./executor" || request === "./storage") {
      return new Proxy({}, { get: () => () => null });
    }
    return origRequire(request);
  };
  mod._compile(outputText, filename);
  return mod.exports;
}

function loadShortcuts() {
  const filename = path.resolve(__dirname, "../src/components/shortcuts.ts");
  const source = fs.readFileSync(filename, "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const origRequire = mod.require.bind(mod);
  mod.require = (request) => {
    if (request === "@raycast/api") {
      return {};
    }
    return origRequire(request);
  };
  mod._compile(outputText, filename);
  return mod.exports;
}

describe("X05: deduplicate commands during search with unique item IDs", () => {
  it("keeps each command once across sections while preserving section prefixes", () => {
    const cmdA = ALL_COMMANDS[0];
    const cmdB = ALL_COMMANDS[1];
    const normalized = normalizeCommandSections([
      { key: "fav", title: "Favorites", commands: [cmdA] },
      { key: "cat", title: "Category", commands: [cmdA, cmdB] },
    ]);
    const deduped = deduplicateCommandsForSearch(normalized);
    assert.deepEqual(
      deduped.map((s) => [s.key, s.commands.map((c) => c.id)]),
      [
        ["fav", [cmdA.id]],
        ["cat", [cmdB.id]],
      ],
    );
    assert.notEqual(deduped[0].itemPrefix, deduped[1].itemPrefix);
  });
});

describe("X01 & X09: unified search across tools, presets, and pipelines", () => {
  const commandsById = new Map(ALL_COMMANDS.map((c) => [c.id, c]));
  const normalizedSections = normalizeCommandSections(COMMAND_SECTIONS);
  const presets = [
    {
      id: "pr1",
      commandId: "textPowerTools.sortLines",
      name: "Sort Invoices Numeric",
      params: { method: "numeric", direction: "ascending" },
      updatedAt: 1,
    },
  ];
  const pipelines = [
    {
      id: "pl1",
      name: "Clean Invoice Export",
      description: "Trim and deduplicate invoice rows",
      builtIn: false,
      steps: [{ commandId: "textPowerTools.trimLines", params: {} }],
    },
  ];

  it("returns matching presets and pipelines alongside deduplicated commands", () => {
    const res = buildUnifiedSearchSections({
      query: "invoice",
      commandSections: normalizedSections,
      presets,
      pipelines,
      commandsById,
      savedOnly: false,
    });
    assert.equal(res.presets.length, 1);
    assert.equal(res.pipelines.length, 1);
    assert.ok(res.commandSections.length > 0);

    const allIds = res.commandSections.flatMap((s) => s.commands.map((c) => c.id));
    assert.equal(new Set(allIds).size, allIds.length);
  });

  it("filters exclusively to saved presets & pipelines when savedOnly is true", () => {
    const res = buildUnifiedSearchSections({
      query: "",
      commandSections: normalizedSections,
      presets,
      pipelines,
      commandsById,
      savedOnly: true,
    });
    assert.equal(res.commandSections.length, 0);
    assert.equal(res.presets.length, 1);
    assert.equal(res.pipelines.length, 1);
  });
});

describe("X03, X08, X09, X10, X12: pin badges, shortcuts, and help markdown", () => {
  it("formats stable 1-based pin slot badges", () => {
    assert.equal(getPinSlotBadge(0), "Pin #1");
    assert.equal(getPinSlotBadge(4), "Pin #5");
  });

  it("defines X08/X09/X10/X12 shortcuts and builds contextual help markdown", () => {
    const s = loadShortcuts();
    assert.equal(s.pinShortcuts.length, 5);
    assert.deepEqual(s.pinShortcuts[0].macOS, { modifiers: ["cmd", "opt"], key: "1" });
    assert.deepEqual(s.pinShortcuts[4].Windows, { modifiers: ["ctrl", "alt"], key: "5" });
    assert.deepEqual(s.toggleSavedFilterShortcut.macOS, { modifiers: ["cmd", "shift"], key: "b" });
    assert.deepEqual(s.toggleLayoutShortcut.macOS, { modifiers: ["cmd", "shift"], key: "v" });
    assert.deepEqual(s.shortcutHelpShortcut.macOS, { modifiers: ["cmd", "shift"], key: "/" });

    const md = s.buildShortcutHelpMarkdown(
      "Home",
      [{ shortcut: "Cmd/Ctrl+Shift+B", action: "Toggle saved filter" }],
      "Not bound on Home.",
      ["No input available."],
    );
    assert.match(md, /Shortcuts — Home/);
    assert.match(md, /Not bound on Home\./);
    assert.match(md, /Toggle saved filter/);
    assert.match(md, /No input available\./);
  });
});

describe("X17: unified non-color-only status indicators", () => {
  it("pairs icons with clear text labels for light and dark themes", () => {
    assert.equal(STATUS_INDICATORS.private.label, "Private");
    assert.equal(STATUS_INDICATORS.manualConfirmation.label, "Review Required");
    assert.equal(
      formatStatusBadgeText({
        isPrivate: true,
        isFavorite: true,
        pinIndex: 1,
        isRecent: true,
        requiresManualConfirmation: true,
      }),
      "Review · Private · Pin #2 · Recent",
    );
  });
});

describe("B32: CompareSettingsView side-by-side comparison", () => {
  it("compares two configurations on fixed input without mutating input or settings", () => {
    const { compareTwoConfigurations } = loadTsxExports("src/components/CompareSettingsView.tsx");
    const changeCase = ALL_COMMANDS.find((c) => c.id === "textPowerTools.changeCase");
    const res = compareTwoConfigurations(
      changeCase,
      "hello world",
      "",
      DEFAULT_SETTINGS,
      { caseType: "camelCase" },
      { caseType: "snakeCase" },
    );
    assert.equal(res.resultA.output, "helloWorld");
    assert.equal(res.resultB.output, "hello_world");
    assert.match(res.markdown, /Output A/);
    assert.match(res.markdown, /Output B/);
    assert.match(res.markdown, /defaults and sticky params are not modified/);
    assert.match(res.markdown, /Inline Change \(A → B\)/);
  });
});

describe("Wave B1 UI wiring smoke checks (X13, X04, X18, X14)", () => {
  it("provides static samples, suggestion reasons, cached stats, and inline highlights", () => {
    assert.ok(getStaticCommandSample("textPowerTools.changeCase"));
    const suggestions = getInputSuggestionsWithReasons('{"a":1,"b":2}');
    assert.ok(suggestions.length > 0 && suggestions.every((s) => s.reason.length > 0));
    const stats = getInputStats("line1\r\nline2");
    assert.equal(stats.lineEnding, "CRLF");
    assert.equal(stats.lines, 2);
    const inline = formatInlineChangeHighlight("hello world", "hello Raycast");
    assert.equal(inline.changed, true);
  });
});
