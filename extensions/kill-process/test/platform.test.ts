import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
  getFileIcon,
  getKillAllCommand,
  getKillCommand,
  getKillTreeCommand,
  getProcessListCommandSpec,
  getRestartLaunchPath,
  normalizeWindowsPath,
} from "../src/utils/platform";
import { Process } from "../src/types";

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

test("builds the macOS kill tree command for every grouped process id and ignores invalid ids", () => {
  if (process.platform === "win32") {
    assert.equal(getKillTreeCommand([100, 101]), "taskkill /T /PID 100");
    return;
  }

  const command = getKillTreeCommand([100, 101, 101, 0, -1]);
  assert.match(command, /for root_pid in 100 101; do/);
  assert.match(command, /kill -TERM "\$target_pid"/);
  assert.doesNotMatch(command, /for root_pid in 100 101 0/);
  assert.equal(getKillTreeCommand([0, -5]), "true");

  const forced = getKillTreeCommand([100, 101], true);
  assert.match(forced, /sudo kill -9 "\$target_pid"/);
});

test("resolves macOS restart launch paths for bundle and standalone grouped processes only when real paths exist", () => {
  if (process.platform !== "darwin") {
    return;
  }

  const base: Process = {
    id: 100,
    pid: 1,
    cpu: 0,
    mem: 0,
    type: "aggregatedApp",
    path: "",
    processName: "app",
    appName: undefined,
  };

  assert.equal(
    getRestartLaunchPath({ ...base, path: "/Applications/Docker.app/Contents/MacOS/com.docker.backend" }),
    "/Applications/Docker.app",
  );
  assert.equal(getRestartLaunchPath({ ...base, path: "/usr/local/bin/claude" }), "/usr/local/bin/claude");
  assert.equal(getRestartLaunchPath({ ...base, path: "responsible:100" }), null);
});

test("a grouped row led by an app extension asks for no app icon of the wrong path", () => {
  const icon = getFileIcon({
    id: 1,
    pid: 0,
    cpu: 0,
    mem: 0,
    type: "aggregatedApp",
    path: "/System/Library/ExtensionKit/Extensions/WebThumbnailExtension.appex/Contents/MacOS/WebThumbnailExtension",
    processName: "WebThumbnailExtension",
    appName: "WebThumbnailExtension",
  });

  assert.notDeepEqual(icon, { fileIcon: "/System/Library/ExtensionKit/Extensions/WebThumbnailExtension.app" });
});

test("a kill command without descend ends only the named processes", () => {
  if (process.platform === "win32") {
    return;
  }

  const flat = getKillTreeCommand([300, 302], false, false);
  assert.doesNotMatch(flat, /pgrep/);
  assert.match(flat, /for root_pid in 300 302; do/);
  assert.match(getKillTreeCommand([300, 302]), /pgrep -P/);
});
