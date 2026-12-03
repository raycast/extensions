import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
  getKillAllCommand,
  getKillCommand,
  getProcessListCommandSpec,
  normalizeWindowsPath,
} from "../src/utils/platform";

test("uses direct ps invocation for macOS process listing", () => {
  assert.deepEqual(getProcessListCommandSpec(), {
    executable: "ps",
    args: ["-eo", "pid,ppid,pcpu,rss,comm"],
    env: { LC_ALL: "en_US.UTF-8" },
  });
});

test("keeps extended length windows paths pointing at the same file", () => {
  const cases: [string, string][] = [
    [String.raw`\\?\C:\Program Files\App\App.exe`, String.raw`C:\Program Files\App\App.exe`],
    [String.raw`C:\Program Files\App\App.exe`, String.raw`C:\Program Files\App\App.exe`],
    [String.raw`\\?\UNC\server\share\App.exe`, String.raw`\\server\share\App.exe`],
    [String.raw`\\server\share\App.exe`, String.raw`\\server\share\App.exe`],
    ["", ""],
  ];

  for (const [input, expected] of cases) {
    assert.equal(normalizeWindowsPath(input), expected, input);
  }
});

test("quotes a process name for the macOS kill all command", () => {
  assert.equal(getKillAllCommand("Foo's Bar"), "killall 'Foo'\\''s Bar'");
  assert.equal(getKillAllCommand("node", true), "PROC_NAME='node' zsh -c 'sudo killall \"$PROC_NAME\"'");
});

test("builds the kill command for one process id", () => {
  // Fails if the platform branches are ever swapped; the expected text depends on where it runs.
  const expected = process.platform === "win32" ? "taskkill /PID 42" : "kill -9 42";
  assert.equal(getKillCommand(42), expected);
});
