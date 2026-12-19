const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function transport(reply, error = null) {
  const calls = [];
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, "../src/windows-automation.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
  }).outputText;
  vm.runInNewContext(source, {
    exports,
    Buffer,
    clearTimeout,
    setTimeout: (fn, ms) => setTimeout(fn, error?.killed ? 1 : ms),
    Error,
    process: { env: { SystemRoot: "C:\\Windows" } },
    require(name) {
      if (name === "@raycast/api") return { environment: { assetsPath: "C:\\Extension With Spaces\\assets" } };
      if (name === "path") return path.win32;
      if (name === "child_process")
        return {
          spawn: (exe, args, options) => {
            const child = new (require("events").EventEmitter)();
            child.stdout = new (require("stream").PassThrough)();
            child.stderr = new (require("stream").PassThrough)();
            child.stdin = new (require("stream").PassThrough)();
            child.exitCode = null;
            child.kill = () => {
              child.killed = true;
            };
            calls.push({ exe, args, options, child });
            function respond() {
              if (reply) child.stdout.write(reply + "\n");
              else if (!error?.killed) child.emit("error", error);
            }
            process.nextTick(respond);
            child.stdin.on("data", respond);
            return child;
          },
        };
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return { ...exports, calls };
}

test("PowerShell arguments preserve arbitrary text as data, with hidden window and timeout", async () => {
  const h = transport('{"ok":true,"result":true}');
  const space = "Work'; $(Write-Output injected) \"\n日本語";
  assert.equal(await h.runWindowsAutomation("switch-space", { space }), true);
  const call = h.calls[0];
  assert.equal(call.exe, "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
  assert.equal(call.args[call.args.indexOf("-File") + 1], "C:\\Extension With Spaces\\assets\\windows-automation.ps1");
  assert.deepEqual(JSON.parse(Buffer.from(call.args.at(-2), "base64").toString("utf8")), {
    space,
    operation: "switch-space",
  });
  assert.equal(call.options.windowsHide, true);
  assert.equal(call.args.at(-1), "-Worker");
  assert.equal(call.options.shell, undefined);
  assert.equal(call.args.includes("-ExecutionPolicy"), false);
});

test("helper errors remain actionable", async () => {
  const h = transport('{"ok":false,"error":"TAB_NOT_FOUND: Refresh the tab list."}', new Error("exit 1"));
  await assert.rejects(() => h.runWindowsAutomation("close-tab"), /TAB_NOT_FOUND/);
});

test("timeouts and blocked scripts report distinct errors", async () => {
  await assert.rejects(() => transport("", { killed: true }).runWindowsAutomation("tabs"), /timed out/);
  await assert.rejects(() => transport("", new Error("policy")).runWindowsAutomation("tabs"), /script policy/);
});

test("malformed helper output cannot be mistaken for successful automation", async () => {
  await assert.rejects(() => transport("not JSON").runWindowsAutomation("tabs"), /Could not run/);
});

test("tab search and following actions share a serialized worker", async () => {
  const h = transport('{"ok":true,"result":true}');
  const results = await Promise.all(["search-tabs", "focus-tab", "close-tab"].map((op) => h.runWindowsAutomation(op)));
  assert.deepEqual(results, [true, true, true]);
  assert.equal(h.calls.length, 1);
});
