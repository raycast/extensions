const { describe, it, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const calls = [];
const data = new Map();

const raycastApiStub = {
  PopToRootType: { Default: "default", Immediate: "immediate", Suspended: "suspended" },
  Toast: { Style: { Success: "success", Failure: "failure" } },
  Clipboard: {
    async paste(text) {
      calls.push({ fn: "Clipboard.paste", args: [text] });
    },
    async copy(text) {
      calls.push({ fn: "Clipboard.copy", args: [text] });
    },
    async readText() {
      return "";
    },
  },
  async getSelectedText() {
    return "";
  },
  async showHUD(title, options) {
    calls.push({ fn: "showHUD", args: [title, options] });
  },
  async showToast(options) {
    calls.push({ fn: "showToast", args: [options] });
  },
  LocalStorage: {
    async getItem(key) {
      return data.get(key);
    },
    async setItem(key, value) {
      data.set(key, value);
    },
    async removeItem(key) {
      data.delete(key);
    },
  },
  getPreferenceValues() {
    return { recordOutputHistory: true };
  },
};

const raycastUtilsStub = {
  async showFailureToast(err, opts) {
    calls.push({ fn: "showFailureToast", args: [err, opts] });
  },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === "@raycast/api") return raycastApiStub;
  if (request === "@raycast/utils") return raycastUtilsStub;
  return originalLoad.call(this, request, parent, isMain);
};

const { ALL_COMMANDS } = require("../src/lib/commands.ts");
const { runPipeline } = require("../src/lib/pipelines.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const executorPath = require.resolve("../src/components/executor.ts");
const executor = require(executorPath);

after(() => {
  Module._load = originalLoad;
  delete require.cache[executorPath];
});

beforeEach(() => {
  calls.length = 0;
  data.clear();
});

describe("phase 8 end-to-end 3-step pipeline", () => {
  const commandsById = new Map(ALL_COMMANDS.map((cmd) => [cmd.id, cmd]));
  const steps = [
    {
      commandId: "textPowerTools.jsonTransform",
      params: { mode: "extractPath", path: "users[*].id" },
    },
    {
      commandId: "textPowerTools.compareTextLists",
      params: { mode: "diffFirstOnly" },
    },
    {
      commandId: "textPowerTools.linesToList",
      params: { mode: "sqlNumbers" },
    },
  ];

  const syntheticPipelineCommand = {
    id: "pipeline.phase8-e2e",
    title: "Extract New User IDs as SQL IN",
    category: "Format",
    kind: "transform",
    execute: () => ({ output: "" }),
  };

  it("runs jsonTransform -> compareTextLists -> linesToList and copies only at the end", async () => {
    // Run 1
    const run1 = runPipeline(
      steps,
      commandsById,
      '{"users":[{"id":101},{"id":104},{"id":109}]}',
      "101\n103",
      DEFAULT_SETTINGS,
      true,
    );
    assert.equal(run1.output, "(104, 109)");
    assert.equal(run1.steps.length, 3);
    assert.equal(calls.length, 0, "Intermediate pipeline steps must not touch clipboard");

    await executor.deliverResult(
      syntheticPipelineCommand,
      {
        output: run1.output,
        history: {
          input: '{"users":[{"id":101},{"id":104},{"id":109}]}',
          stepIds: steps.map((s) => s.commandId),
          isPipeline: true,
        },
      },
      "copy",
      { useHUD: true },
    );
    assert.deepEqual(
      calls.filter((c) => c.fn.startsWith("Clipboard.")),
      [{ fn: "Clipboard.copy", args: ["(104, 109)"] }],
    );

    // Run 2
    calls.length = 0;
    const run2 = runPipeline(
      steps,
      commandsById,
      '{"users":[{"id":104},{"id":110}]}',
      "104",
      DEFAULT_SETTINGS,
      true,
    );
    assert.equal(run2.output, "(110)");
    assert.equal(run2.steps.length, 3);
    assert.equal(calls.length, 0, "Intermediate pipeline steps must not touch clipboard");

    await executor.deliverResult(
      syntheticPipelineCommand,
      {
        output: run2.output,
        history: {
          input: '{"users":[{"id":104},{"id":110}]}',
          stepIds: steps.map((s) => s.commandId),
          isPipeline: true,
        },
      },
      "copy",
      { useHUD: true },
    );
    assert.deepEqual(
      calls.filter((c) => c.fn.startsWith("Clipboard.")),
      [{ fn: "Clipboard.copy", args: ["(110)"] }],
    );
  });
});
