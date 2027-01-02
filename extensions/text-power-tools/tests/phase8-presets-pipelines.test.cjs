const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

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
        Detail: Object.assign(() => null, { Metadata: { Label: () => null, Separator: () => null } }),
        Form: Object.assign(() => null, {
          Description: () => null,
          TextField: () => null,
          TextArea: () => null,
          Dropdown: Object.assign(() => null, { Item: () => null }),
          PasswordField: () => null,
        }),
        Grid: Object.assign(() => null, {
          Fit: { Contain: "contain" },
          Inset: { Small: "small" },
          Item: () => null,
          Section: () => null,
          Dropdown: Object.assign(() => null, { Item: () => null }),
        }),
        Icon: new Proxy({}, { get: (_, k) => String(k) }),
        Keyboard: { Shortcut: { Common: {} } },
        LaunchType: { UserInitiated: "userInitiated" },
        List: Object.assign(() => null, {
          Item: Object.assign(() => null, { Detail: () => null }),
          Section: () => null,
          EmptyView: () => null,
          Dropdown: Object.assign(() => null, { Item: () => null, Section: () => null }),
        }),
        Toast: { Style: { Success: "success", Failure: "failure" } },
        confirmAlert: async () => false,
        launchCommand: async () => {},
        showToast: async () => {},
        useNavigation: () => ({ push() {}, pop() {} }),
      };
    }
    if (request === "@raycast/utils") {
      return { showFailureToast: async () => {} };
    }
    if (request.startsWith("./")) {
      const resolvedBase = path.resolve(path.dirname(filename), request);
      if (
        request === "./executor" ||
        request === "./settings" ||
        request === "./storage" ||
        request === "./shortcuts" ||
        fs.existsSync(`${resolvedBase}.tsx`) ||
        (!fs.existsSync(`${resolvedBase}.ts`) && !fs.existsSync(resolvedBase))
      ) {
        return new Proxy({}, { get: () => () => null });
      }
    }
    return origRequire(request);
  };
  mod._compile(outputText, filename);
  return mod.exports;
}

const { ALL_COMMANDS } = require("../src/lib/commands.ts");
const {
  getActivePipelineSteps,
  pipelineHasSensitiveStep,
  pipelineNeedsSigningKey,
  runPipeline,
} = require("../src/lib/pipelines.ts");
const {
  createToolPreset,
  deleteToolPreset,
  duplicateToolPreset,
  getPresetsForCommand,
  parseToolPresets,
  renameToolPreset,
} = require("../src/lib/presets.ts");
const { ADVANCED_COMMANDS } = require("../src/lib/registry/advanced.ts");
const {
  parseSlotMetadataMap,
  searchSlotsByNameOrContent,
  updateSlotMetadata,
} = require("../src/lib/slotMeta.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");

const mockCommand = {
  id: "test.sample",
  title: "Sample Command",
  category: "Format",
  kind: "transform",
  parameters: [
    { name: "mode", label: "Mode", type: "select", defaultValue: "a", options: [{ title: "A", value: "a" }, { title: "B", value: "b" }] },
    { name: "prefix", label: "Prefix", type: "text", defaultValue: "" },
    { name: "secret", label: "Secret", type: "text", persist: false },
  ],
  execute: ({ input }) => ({ output: input }),
};

const otherCommand = {
  id: "test.other",
  title: "Other Command",
  category: "Format",
  kind: "transform",
  parameters: [{ name: "flag", label: "Flag", type: "text", defaultValue: "" }],
  execute: ({ input }) => ({ output: input }),
};

describe("tool presets", () => {
  it("parses valid JSON and drops corrupt or invalid entries", () => {
    assert.deepEqual(parseToolPresets(undefined), []);
    assert.deepEqual(parseToolPresets("{invalid"), []);
    assert.deepEqual(parseToolPresets("{}"), []);

    const raw = JSON.stringify([
      { id: "p1", commandId: "test.sample", name: "  Clean  ", params: { mode: "b" }, updatedAt: 100 },
      { id: "", commandId: "test.sample", name: "Bad", params: {}, updatedAt: 100 },
      { id: "p2", commandId: "test.sample", name: "BadParams", params: { mode: 123 }, updatedAt: 100 },
      { id: "p3", commandId: "test.sample", name: "BadTime", params: {}, updatedAt: "nope" },
    ]);
    const parsed = parseToolPresets(raw);
    assert.deepEqual(parsed, [
      { id: "p1", commandId: "test.sample", name: "Clean", params: { mode: "b" }, updatedAt: 100 },
    ]);
  });

  it("creates presets stripping persist:false params and rejects duplicates unless overwrite=true", () => {
    const initial = [];
    const list1 = createToolPreset(
      initial,
      mockCommand,
      "  My Preset  ",
      { mode: "b", prefix: ">>", secret: "top-secret", extra: "ignored" },
      { id: "p1", nowMs: 1000 },
    );
    assert.equal(initial.length, 0);
    assert.deepEqual(list1, [
      { id: "p1", commandId: "test.sample", name: "My Preset", params: { mode: "b", prefix: ">>" }, updatedAt: 1000 },
    ]);

    assert.throws(
      () => createToolPreset(list1, mockCommand, "my preset", { mode: "a" }),
      /already exists/i,
    );

    // Same name allowed for a different command
    const list2 = createToolPreset(list1, otherCommand, "My Preset", { flag: "1" }, { id: "p2", nowMs: 1500 });
    assert.equal(list2.length, 2);

    // Overwrite replaces in place
    const list3 = createToolPreset(
      list2,
      mockCommand,
      "My Preset",
      { mode: "a", prefix: "--", secret: "never-saved" },
      { overwrite: true, nowMs: 2000 },
    );
    assert.equal(list3.length, 2);
    assert.deepEqual(list3[0], {
      id: "p1",
      commandId: "test.sample",
      name: "My Preset",
      params: { mode: "a", prefix: "--" },
      updatedAt: 2000,
    });
  });

  it("renames, duplicates, deletes, and filters presets immutably", () => {
    let presets = createToolPreset([], mockCommand, "Alpha", { mode: "a", prefix: "x" }, { id: "p1", nowMs: 100 });
    presets = createToolPreset(presets, mockCommand, "Beta", { mode: "b" }, { id: "p2", nowMs: 200 });
    presets = createToolPreset(presets, otherCommand, "Alpha", { flag: "y" }, { id: "p3", nowMs: 300 });

    assert.throws(() => renameToolPreset(presets, "p1", "beta"), /already exists/i);
    assert.throws(() => renameToolPreset(presets, "missing", "Gamma"), /not found/i);

    const renamed = renameToolPreset(presets, "p1", "  Gamma  ", { nowMs: 400 });
    assert.equal(renamed[0].name, "Gamma");
    assert.equal(presets[0].name, "Alpha");

    const dup1 = duplicateToolPreset(renamed, "p1", { id: "p4", nowMs: 500 });
    assert.equal(dup1[3].name, "Gamma Copy");
    assert.deepEqual(dup1[3].params, { mode: "a", prefix: "x" });
    assert.notEqual(dup1[3].params, dup1[0].params);

    const dup2 = duplicateToolPreset(dup1, "p1", { id: "p5", nowMs: 600 });
    assert.equal(dup2[4].name, "Gamma Copy 2");

    assert.throws(() => duplicateToolPreset(dup2, "p1", { name: "Beta" }), /already exists/i);

    assert.equal(getPresetsForCommand(dup2, "test.sample").length, 4);
    assert.equal(getPresetsForCommand(dup2, "test.other").length, 1);

    const deleted = deleteToolPreset(dup2, "p2");
    assert.equal(deleted.length, 4);
    assert.equal(deleted.some((p) => p.id === "p2"), false);
  });
});

describe("slot metadata", () => {
  it("parses valid metadata and ignores invalid keys/values", () => {
    assert.deepEqual(parseSlotMetadataMap(undefined), {});
    assert.deepEqual(parseSlotMetadataMap("not json"), {});
    assert.deepEqual(parseSlotMetadataMap("[]"), {});

    const raw = JSON.stringify({
      1: { name: "  API Header  ", updatedAt: 12345 },
      2: { name: "   " },
      3: { updatedAt: 67890 },
      badKey: { name: "Ignored" },
      4: { name: 42, updatedAt: "bad" },
    });
    assert.deepEqual(parseSlotMetadataMap(raw), {
      1: { name: "API Header", updatedAt: 12345 },
      3: { updatedAt: 67890 },
    });
  });

  it("updates metadata immutably without touching raw textSlot storage", () => {
    const start = {};
    const step1 = updateSlotMetadata(start, 1, { name: "  Greeting  ", updatedAt: 100 });
    assert.deepEqual(start, {});
    assert.deepEqual(step1, { 1: { name: "Greeting", updatedAt: 100 } });

    const step2 = updateSlotMetadata(step1, 1, { name: "   " });
    assert.deepEqual(step2, { 1: { updatedAt: 100 } });

    const step3 = updateSlotMetadata(step2, 1, { updatedAt: undefined });
    assert.deepEqual(step3, {});

    assert.throws(() => updateSlotMetadata(start, 0, { name: "bad" }), /positive integer/);
  });

  it("searches slots by name or content case-insensitively", () => {
    const slots = [
      { id: 1, name: "Email Sig", content: "Best regards, Alice" },
      { id: 2, name: "SQL Snippet", content: "SELECT * FROM users" },
      { id: 3, content: "plain legacy slot" },
    ];
    assert.equal(searchSlotsByNameOrContent(slots, "").length, 3);
    assert.deepEqual(searchSlotsByNameOrContent(slots, "sql").map((s) => s.id), [2]);
    assert.deepEqual(searchSlotsByNameOrContent(slots, "alice").map((s) => s.id), [1]);
    assert.deepEqual(searchSlotsByNameOrContent(slots, "legacy").map((s) => s.id), [3]);
    assert.deepEqual(searchSlotsByNameOrContent(slots, "missing"), []);
  });
});

describe("phase 8 pipeline integration with advanced commands", () => {
  it("runs enabled steps up to a target index and tracks sensitivity across disabled steps", () => {
    const commandsById = new Map([...ALL_COMMANDS, ...ADVANCED_COMMANDS].map((cmd) => [cmd.id, cmd]));
    const steps = [
      { commandId: "textPowerTools.trimLines", params: { direction: "both" } },
      { commandId: "textPowerTools.jwt", params: { direction: "encodeHS256" }, enabled: false },
      { commandId: "textPowerTools.applyTemplate", params: { template: "{{n}}. {{line}}" } },
      { commandId: "textPowerTools.multiFindReplace", params: { rules: "alpha => ALPHA", mode: "literal" } },
    ];

    assert.equal(pipelineHasSensitiveStep(steps), true);
    assert.equal(pipelineNeedsSigningKey(steps), false);
    assert.equal(getActivePipelineSteps(steps, 2).length, 2);

    const partial = runPipeline(steps, commandsById, "  alpha \n beta  ", "", DEFAULT_SETTINGS, true, 2);
    assert.equal(partial.output, "1. alpha\n2. beta");
    assert.deepEqual(
      partial.steps.map((t) => t.stepIndex),
      [0, 2],
    );
  });
});

describe("B46 pipeline transfer flow (PipelineWorkbench -> index -> CommandBrowser)", () => {
  it("transfers saved steps with disabled flags, strips persist:false params, and supports full single-step undo", () => {
    const { createPipelineTransferContext } = loadTsxExports("src/components/PipelineWorkbench.tsx");
    const {
      createInitialChainState,
      pushChainStepState,
      undoChainStepState,
      formatUndoChainActionTitle,
    } = loadTsxExports("src/components/CommandBrowser.tsx");

    const effectiveSteps = [
      { commandId: "textPowerTools.trimLines", params: { direction: "both" } },
      { commandId: "textPowerTools.jwt", params: { direction: "encodeHS256", secret: "ephemeral-secret" }, enabled: false },
      { commandId: "textPowerTools.sortLines", params: { method: "natural", direction: "ascending" } },
    ];
    const originalSnapshot = JSON.stringify(effectiveSteps);

    const ctx = createPipelineTransferContext("a\nb", effectiveSteps, "");
    assert.equal(ctx.initialInput, "a\nb");
    assert.equal(ctx.initialChainInput, "");
    assert.equal(ctx.chainSteps.length, 3);
    assert.equal(ctx.chainSteps[1].enabled, false);
    assert.equal(ctx.chainSteps[1].params.secret, undefined);
    assert.equal(JSON.stringify(effectiveSteps), originalSnapshot);

    // index.tsx forwards launchContext.{initialInput, chainSteps, initialChainInput} into CommandBrowser
    const indexSrc = fs.readFileSync(path.resolve(__dirname, "../src/index.tsx"), "utf8");
    assert.match(indexSrc, /initialInput=\{props\.launchContext\?\.initialInput\}/);
    assert.match(indexSrc, /initialChainSteps=\{props\.launchContext\?\.chainSteps\}/);
    assert.match(indexSrc, /initialChainInput=\{props\.launchContext\?\.initialChainInput\}/);

    // CommandBrowser initializes session state with a single undo record targeting count 0
    const transferredState = createInitialChainState(ctx.initialInput, ctx.chainSteps, ctx.initialChainInput);
    assert.equal(transferredState.steps.length, 3);
    assert.equal(transferredState.originInput, "");
    assert.deepEqual(transferredState.undoStack, [{ previousText: "", previousStepCount: 0 }]);

    // Subsequent manual step pushes its own entry
    const withManual = pushChainStepState(transferredState, "A\nB", {
      commandId: "textPowerTools.changeCase",
      params: { caseType: "upperCase" },
    });
    assert.equal(withManual.steps.length, 4);
    assert.equal(formatUndoChainActionTitle(withManual.steps, withManual.undoStack), "Undo Last Chain Step");

    const backToTransferred = undoChainStepState(withManual);
    assert.equal(backToTransferred.nextState.steps.length, 3);
    assert.equal(backToTransferred.nextState.steps[1].enabled, false);
    assert.equal(backToTransferred.restoredText, "a\nb");

    const backToOrigin = undoChainStepState(backToTransferred.nextState);
    assert.equal(backToOrigin.nextState.steps.length, 0);
    assert.equal(backToOrigin.restoredText, "");
    assert.equal(backToOrigin.nextState.originInput, null);
  });
});
