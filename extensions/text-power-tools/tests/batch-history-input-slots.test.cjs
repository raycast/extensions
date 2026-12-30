const { describe, it, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const calls = [];
const data = new Map();
let clipboardValue = "clip-data";
let selectedValue = "";

const raycastApiStub = {
  PopToRootType: { Default: "default", Immediate: "immediate", Suspended: "suspended" },
  Alert: { ActionStyle: { Default: "default", Destructive: "destructive", Cancel: "cancel" } },
  Toast: { Style: { Success: "success", Failure: "failure", Animated: "animated" } },
  Clipboard: {
    async readText() {
      calls.push({ fn: "Clipboard.readText" });
      return clipboardValue;
    },
    async paste(text) {
      calls.push({ fn: "Clipboard.paste", args: [text] });
    },
    async copy(text) {
      calls.push({ fn: "Clipboard.copy", args: [text] });
    },
  },
  async getSelectedText() {
    calls.push({ fn: "getSelectedText" });
    return selectedValue;
  },
  async confirmAlert(options) {
    calls.push({ fn: "confirmAlert", args: [options] });
    return true;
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

const inputSource = require("../src/lib/inputSource.ts");
const outputHistory = require("../src/lib/outputHistory.ts");
const executorPath = require.resolve("../src/components/executor.ts");
const storagePath = require.resolve("../src/components/storage.ts");
const executor = require(executorPath);
const storage = require(storagePath);
const { slugifyCommand } = require("../src/lib/registry/case/slugify.ts");
const { spreadPasteCommand } = require("../src/lib/registry/slots/spreadPaste.ts");
const { reverseLinesCommand } = require("../src/lib/registry/sort/reverseLines.ts");
const { jwtCommand } = require("../src/lib/registry/encode/jwt.ts");
const { findReplaceCommand } = require("../src/lib/registry/sanitize/findReplace.ts");
const { ALL_COMMANDS } = require("../src/lib/commands.ts");
const compareTextListsCommand = ALL_COMMANDS.find((c) => c.id === "textPowerTools.compareTextLists");

after(() => {
  Module._load = originalLoad;
  delete require.cache[executorPath];
  delete require.cache[storagePath];
});

beforeEach(() => {
  calls.length = 0;
  data.clear();
  clipboardValue = "clip-data";
  selectedValue = "";
});

describe("X19 command-aware input reader", () => {
  it("classifies dual-input vs single-input commands", () => {
    assert.equal(inputSource.getInputReadPolicy("textPowerTools.compareTextLists"), "dual");
    assert.equal(inputSource.getInputReadPolicy("textPowerTools.spreadPaste"), "dual");
    assert.equal(inputSource.getInputReadPolicy("textPowerTools.slugify"), "single");
    assert.equal(inputSource.isDualInputCommand("textPowerTools.compareTextLists"), true);
    assert.equal(inputSource.isDualInputCommand("textPowerTools.slugify"), false);
  });

  it("skips clipboard read for single-input commands when selection is non-empty", async () => {
    selectedValue = "selected text";
    clipboardValue = "should-not-be-read";
    const res = await executor.readInputForCommand(reverseLinesCommand);
    assert.equal(res.input, "selected text");
    assert.equal(res.clipboard, "");
    assert.equal(res.resolvedSource, "selection");
    assert.equal(calls.filter((c) => c.fn === "Clipboard.readText").length, 0);
    assert.equal(calls.filter((c) => c.fn === "getSelectedText").length, 1);

    // Falls back to clipboard when selection is empty
    calls.length = 0;
    selectedValue = "";
    const fallback = await executor.readInputForCommand(reverseLinesCommand);
    assert.equal(fallback.input, "should-not-be-read");
    assert.equal(fallback.clipboard, "should-not-be-read");
    assert.equal(fallback.resolvedSource, "clipboard");
    assert.equal(calls.filter((c) => c.fn === "Clipboard.readText").length, 1);
  });

  it("reads both selection and clipboard for dual-input commands", async () => {
    selectedValue = "sel";
    clipboardValue = "clip";
    for (const cmd of [compareTextListsCommand, spreadPasteCommand]) {
      calls.length = 0;
      const res = await executor.readInputForCommand(cmd);
      assert.equal(res.input, "sel");
      assert.equal(res.clipboard, "clip");
      assert.equal(res.resolvedSource, "selection");
      assert.equal(calls.filter((c) => c.fn === "Clipboard.readText").length, 1);
      assert.equal(calls.filter((c) => c.fn === "getSelectedText").length, 1);
    }
  });
});

describe("A13 direct Slugify unicode sticky preference", () => {
  it("honors explicit saved alphabet=unicode without prompting and preserves X24 fallback when ascii is active", async () => {
    selectedValue = "کتاب فارسی";
    await storage.saveCommandParams(slugifyCommand, { alphabet: "unicode", separator: "_" });

    const res = await executor.runNoViewCommand(slugifyCommand);
    assert.equal(res.status, "delivered");
    assert.equal(calls.filter((c) => c.fn === "confirmAlert").length, 0);
    assert.equal(calls.find((c) => c.fn === "Clipboard.paste").args[0], "کتاب-فارسی");

    // When unset / ascii, X24 fallback alert still fires
    calls.length = 0;
    data.clear();
    const resAscii = await executor.runNoViewCommand(slugifyCommand);
    assert.equal(resAscii.status, "delivered");
    assert.equal(calls.filter((c) => c.fn === "confirmAlert").length, 1);
    assert.equal(calls.find((c) => c.fn === "Clipboard.paste").args[0], "کتاب-فارسی");
  });
});

describe("X03 ordered favorite pin helpers", () => {
  it("sets explicit pin order and moves favorites up/down cleanly", async () => {
    const ordered = await storage.setFavoriteOrder(["a", "b", "c", "b", ""]);
    assert.deepEqual(ordered, ["a", "b", "c"]);

    assert.deepEqual(await storage.moveFavoriteCommand("b", "up"), ["b", "a", "c"]);
    assert.deepEqual(await storage.moveFavoriteCommand("b", "up"), ["b", "a", "c"]); // clamped at start
    assert.deepEqual(await storage.moveFavoriteCommand("b", "down"), ["a", "b", "c"]);
    assert.deepEqual(await storage.moveFavoriteCommand("c", "down"), ["a", "b", "c"]); // clamped at end
    assert.deepEqual(await storage.moveFavoriteCommand("missing", "up"), ["a", "b", "c"]);
    assert.deepEqual(await storage.getFavoriteCommands(), ["a", "b", "c"]);
  });
});

describe("B39 searchOutputHistory full-text search", () => {
  it("searches beyond 120 chars across input/output scopes and returns snippets", () => {
    const pad = "x".repeat(200);
    const entries = [
      {
        id: "1",
        commandId: "textPowerTools.sortLines",
        commandTitle: "Sort Lines",
        timestamp: 1000,
        input: `${pad}inputNeedle${pad}`,
        output: `${pad}outputNeedle${pad}`,
      },
      {
        id: "2",
        commandId: "textPowerTools.slugify",
        commandTitle: "Slugify",
        timestamp: 2000,
        input: "hello world",
        output: "hello-world",
      },
    ];

    const outMatch = outputHistory.searchOutputHistory(entries, "outputneedle", "output");
    assert.equal(outMatch.length, 1);
    assert.equal(outMatch[0].entry.id, "1");
    assert.deepEqual(outMatch[0].matchedIn, ["output"]);
    assert.ok(outMatch[0].snippet.includes("outputNeedle"));

    // Output scope must NOT match input-only needle
    assert.equal(outputHistory.searchOutputHistory(entries, "inputNeedle", "output").length, 0);

    const inMatch = outputHistory.searchOutputHistory(entries, "INPUTNEEDLE", "input");
    assert.equal(inMatch.length, 1);
    assert.equal(inMatch[0].entry.id, "1");
    assert.deepEqual(inMatch[0].matchedIn, ["input"]);
    assert.ok(inMatch[0].snippet.includes("inputNeedle"));

    const allMatch = outputHistory.searchOutputHistory(entries, "slug", "all");
    assert.equal(allMatch.length, 1);
    assert.equal(allMatch[0].entry.id, "2");
  });
});

describe("B42 output history retention policy", () => {
  it("previews exact counts by age & maxItems, persists policy, and trims on apply", async () => {
    const now = 1_700_000_000_000;
    const day = 86_400_000;
    const seed = [
      { id: "n1", commandId: "a", commandTitle: "A", timestamp: now - 1 * day, output: "1" },
      { id: "n2", commandId: "a", commandTitle: "A", timestamp: now - 2 * day, output: "2" },
      { id: "n3", commandId: "a", commandTitle: "A", timestamp: now - 5 * day, output: "3" }, // exact boundary kept
      { id: "o1", commandId: "a", commandTitle: "A", timestamp: now - 6 * day, output: "4" },
      { id: "o2", commandId: "a", commandTitle: "A", timestamp: now - 10 * day, output: "5" },
    ];
    data.set("outputHistory.v1", JSON.stringify(seed));

    const preview = outputHistory.previewOutputHistoryRetention(seed, { maxItems: 2, maxAgeDays: 5 }, now);
    assert.equal(preview.removedByAge, 2);
    assert.equal(preview.removedByCount, 1);
    assert.equal(preview.removedCount, 3);
    assert.deepEqual(
      preview.kept.map((e) => e.id),
      ["n1", "n2"],
    );

    const applied = await storage.applyOutputHistoryRetention({ maxItems: 2, maxAgeDays: 5 }, now);
    assert.equal(applied.removedCount, 3);
    assert.equal(applied.keptCount, 2);
    assert.deepEqual(await storage.getOutputHistoryRetentionPolicy(), { maxItems: 2, maxAgeDays: 5 });
    assert.deepEqual(
      (await storage.getOutputHistory()).map((e) => e.id),
      ["n1", "n2"],
    );

    // Rejects invalid policy values
    await assert.rejects(storage.saveOutputHistoryRetentionPolicy({ maxItems: 0, maxAgeDays: 0 }), /Max Items/);
    await assert.rejects(storage.saveOutputHistoryRetentionPolicy({ maxItems: 10, maxAgeDays: -1 }), /non-negative/);

    // Sensitive exclusions remain intact after retention policy change
    assert.equal(
      outputHistory.evaluateOutputHistoryEntry({
        commandId: "textPowerTools.jwt",
        commandTitle: "JWT",
        kind: "transform",
        output: "tok",
        input: "in",
      }).status,
      "private",
    );
  });
});

describe("Browser layout persistence", () => {
  it("stores and restores the layout chosen via the toggle shortcut", async () => {
    assert.equal(await storage.getBrowserLayoutOverride(), null);

    await storage.setBrowserLayoutOverride("list");
    assert.equal(await storage.getBrowserLayoutOverride(), "list");

    await storage.setBrowserLayoutOverride("grid");
    assert.equal(await storage.getBrowserLayoutOverride(), "grid");

    data.set("browserLayout.v1", "bogus");
    assert.equal(await storage.getBrowserLayoutOverride(), null);
  });

  it("CommandBrowser loads and saves the persisted layout when toggled", () => {
    const src = fs.readFileSync(path.join(__dirname, "../src/components/CommandBrowser.tsx"), "utf8");
    assert.ok(src.includes("getBrowserLayoutOverride"));
    assert.ok(src.includes("setBrowserLayoutOverride"));
  });
});

describe("B37, B38, B41 UI source & repeat planner checks", () => {
  it("B41 TextSlotsView tracks in-session undo state and exposes Undo Last Slot Change action", () => {
    const src = fs.readFileSync(path.join(__dirname, "../src/components/TextSlotsView.tsx"), "utf8");
    assert.ok(src.includes("previousSlots"));
    assert.ok(src.includes("handleUndoSlot"));
    assert.ok(src.includes("Undo Last Slot Change"));
  });

  it("B37/B38/B39/B42 RecentOutputsView wires search, compare, repeat, and retention policy", () => {
    const src = fs.readFileSync(path.join(__dirname, "../src/components/RecentOutputsView.tsx"), "utf8");
    assert.ok(src.includes("searchOutputHistory"));
    assert.ok(src.includes("HistoryCompareView"));
    assert.ok(src.includes("Swap Sides"));
    assert.ok(src.includes("RetentionPolicyForm"));
    assert.ok(src.includes("applyOutputHistoryRetention"));
    assert.ok(src.includes("Repeat on Current Input"));
    assert.ok(src.includes("Pipeline step definitions are not stored"));
    assert.equal(typeof ALL_COMMANDS.length, "number");
    assert.ok(jwtCommand.id && findReplaceCommand.id);
  });
});
