import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { labels } from "../src/labels.ts";

const source = readFileSync(new URL("../src/empty-recycle-bin.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
});

// Only mock modules are available to the command. No real PowerShell process can start.
for (const [action, answer] of [
  ["cancel", false],
  ["dismiss", undefined],
  ["confirm", true],
]) {
  test(`empty command: ${action}`, async () => {
    const calls = [];
    const modules = {
      "./labels": { labels },
      "@raycast/api": {
        Icon: { Trash: "trash" },
        Alert: { ActionStyle: { Destructive: "destructive" } },
        confirmAlert: async (options) => {
          calls.push("prompt");
          assert.equal(options.primaryAction.style, "destructive");
          assert.equal(options.dismissAction.title, labels.cancel);
          return answer;
        },
        Toast: { Style: { Animated: "animated" } },
        showToast: async () => ({ hide() {} }),
        showHUD: async () => calls.push("success"),
      },
      "./recycle-bin": { emptyRecycleBin: async () => calls.push("clear") },
    };
    const exports = {};
    runInNewContext(outputText, { exports, require: (name) => modules[name] });
    await exports.default();
    assert.deepEqual(calls, answer === true ? ["prompt", "clear", "success"] : ["prompt"]);
  });
}
