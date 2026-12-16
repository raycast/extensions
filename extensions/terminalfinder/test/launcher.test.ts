import assert from "node:assert/strict";
import test from "node:test";

import {
  buildGhosttyNewWindowAppleScript,
  buildITermAppleScript,
  buildTerminalAppleScript,
  escapeAppleScriptString,
  getTerminalLaunchAction,
} from "../src/launcher";

test("escapeAppleScriptString escapes backslashes and double quotes", () => {
  assert.equal(escapeAppleScriptString("/tmp/a\\b\"c"), "/tmp/a\\\\b\\\"c");
});

test("buildTerminalAppleScript preserves tab behavior when openInNewWindow is false", () => {
  const script = buildTerminalAppleScript({ kind: "finder" }, false);
  assert.match(script, /keystroke "t" using command down/);
  assert.match(script, /do script \("cd " & pathList\) in first window/);
});

test("buildTerminalAppleScript opens a new window when openInNewWindow is true", () => {
  const script = buildTerminalAppleScript({ kind: "path", directory: "/tmp/my \"project\"" }, true);
  assert.doesNotMatch(script, /keystroke "t"/);
  assert.match(script, /set pathList to quoted form of "\/tmp\/my \\\"project\\\""/);
  assert.match(script, /do script \("cd " & pathList\)/);
  assert.doesNotMatch(script, /in first window/);
});

test("buildITermAppleScript preserves tab behavior when openInNewWindow is false", () => {
  const script = buildITermAppleScript({ kind: "finder" }, false);
  assert.match(script, /create tab with default profile/);
});

test("buildITermAppleScript creates a new window when openInNewWindow is true", () => {
  const script = buildITermAppleScript({ kind: "path", directory: "/tmp/iterm dir" }, true);
  assert.doesNotMatch(script, /create tab with default profile/);
  assert.match(script, /if isRunning or hasNoWindows then/);
  assert.match(script, /set targetWindow to \(create window with default profile\)/);
});

test("buildGhosttyNewWindowAppleScript checks running state and configures working directory", () => {
  const script = buildGhosttyNewWindowAppleScript("/Applications/Ghostty.app", "/Users/dev/my project");
  assert.match(script, /if application "\/Applications\/Ghostty\.app" is not running then/);
  assert.match(script, /set cfg to new surface configuration/);
  assert.match(script, /set initial working directory of cfg to "\/Users\/dev\/my project"/);
  assert.match(script, /new window with configuration cfg/);
});

test("getTerminalLaunchAction keeps existing open() behavior when openInNewWindow is false", () => {
  const app = { path: "/Applications/Warp.app", bundleId: "dev.warp.Warp-Stable" };
  assert.deepEqual(getTerminalLaunchAction("Warp", app, "/tmp/demo", false), {
    type: "open",
    target: "/tmp/demo",
    application: "/Applications/Warp.app",
  });
});

test("getTerminalLaunchAction uses Warp URI scheme for standard and Preview builds", () => {
  const dir = "/tmp/with spaces & more";
  const encoded = encodeURIComponent(dir);

  assert.deepEqual(
    getTerminalLaunchAction("Warp", { path: "/Applications/Warp.app", bundleId: "dev.warp.Warp-Stable" }, dir, true),
    {
      type: "open",
      target: `warp://action/new_window?path=${encoded}`,
    },
  );

  assert.deepEqual(
    getTerminalLaunchAction(
      "Warp",
      { path: "/Applications/Warp Preview.app", bundleId: "dev.warp.Warp-Preview" },
      dir,
      true,
    ),
    {
      type: "open",
      target: `warppreview://action/new_window?path=${encoded}`,
    },
  );
});

test("getTerminalLaunchAction builds new window actions for Ghostty, kitty, WezTerm, Terminal, and iTerm", () => {
  const dir = "/tmp/workspace";

  const ghostty = getTerminalLaunchAction(
    "Ghostty",
    { path: "/Applications/Ghostty.app", bundleId: "com.mitchellh.ghostty" },
    dir,
    true,
  );
  assert.equal(ghostty.type, "ghostty-new-window");
  if (ghostty.type === "ghostty-new-window") {
    assert.deepEqual(ghostty.fallbackArgs, [
      "-n",
      "-a",
      "/Applications/Ghostty.app",
      "--args",
      "--working-directory=/tmp/workspace",
    ]);
  }

  assert.deepEqual(
    getTerminalLaunchAction("kitty", { path: "/Applications/kitty.app", bundleId: "net.kovidgoyal.kitty" }, dir, true),
    {
      type: "spawn-open",
      args: ["-n", "-a", "/Applications/kitty.app", "--args", "--directory", dir],
    },
  );

  assert.deepEqual(
    getTerminalLaunchAction(
      "WezTerm",
      { path: "/Applications/WezTerm.app", bundleId: "com.github.wez.wezterm" },
      dir,
      true,
    ),
    {
      type: "spawn-open",
      args: ["-n", "-a", "/Applications/WezTerm.app", "--args", "start", "--cwd", dir],
    },
  );

  const terminal = getTerminalLaunchAction(
    "Terminal",
    { path: "/System/Applications/Utilities/Terminal.app", bundleId: "com.apple.Terminal" },
    dir,
    true,
  );
  assert.equal(terminal.type, "applescript");

  const iterm = getTerminalLaunchAction(
    "iTerm",
    { path: "/Applications/iTerm.app", bundleId: "com.googlecode.iterm2" },
    dir,
    true,
  );
  assert.equal(iterm.type, "applescript");
});

test("getTerminalLaunchAction leaves Tern and Rex unchanged", () => {
  assert.deepEqual(
    getTerminalLaunchAction("Tern", { path: "/Applications/Tern.app", bundleId: "so.stencil.tern" }, "/tmp/dir", true),
    {
      type: "open",
      target: "/tmp/dir",
      application: "/Applications/Tern.app",
    },
  );
});
