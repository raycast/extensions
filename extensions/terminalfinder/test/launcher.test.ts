import assert from "node:assert/strict";
import test from "node:test";

import {
  buildGhosttyNewWindowAppleScript,
  buildITermAppleScript,
  buildTerminalAppleScript,
  expandHomeDirectory,
  getTerminalLaunchAction,
} from "../src/launcher";

test("expandHomeDirectory expands ~ and ~/ without altering other paths", () => {
  assert.equal(expandHomeDirectory("~", "/Users/dev"), "/Users/dev");
  assert.equal(expandHomeDirectory("~/Projects/app", "/Users/dev"), "/Users/dev/Projects/app");
  assert.equal(expandHomeDirectory("/tmp/demo", "/Users/dev"), "/tmp/demo");
  assert.equal(expandHomeDirectory("", "/Users/dev"), "");
});

test("buildTerminalAppleScript preserves tab behavior when openInNewWindow is false", () => {
  const { script, args } = buildTerminalAppleScript({ kind: "finder" }, false);
  assert.deepEqual(args, []);
  assert.match(script, /keystroke "t" using command down/);
  assert.match(script, /do script \("cd " & pathList\) in first window/);
});

test("buildTerminalAppleScript passes path via argv and creates window before activate", () => {
  const dirtyPath = '/tmp/my "project"\n$(whoami)';
  const { script, args } = buildTerminalAppleScript({ kind: "path", directory: dirtyPath }, true);
  assert.deepEqual(args, [dirtyPath]);
  assert.match(script, /on run argv/);
  assert.match(script, /set pathList to quoted form of \(item 1 of argv\)/);
  assert.doesNotMatch(script, /my "project"/);
  assert.doesNotMatch(script, /keystroke "t"/);
  assert.doesNotMatch(script, /in first window/);
  assert.ok(script.indexOf('do script ("cd " & pathList)') < script.indexOf("activate"));
});

test("buildITermAppleScript preserves tab behavior when openInNewWindow is false", () => {
  const { script, args } = buildITermAppleScript({ kind: "finder" }, false);
  assert.deepEqual(args, []);
  assert.match(script, /create tab with default profile/);
});

test("buildITermAppleScript passes path via argv and creates window before activate", () => {
  const { script, args } = buildITermAppleScript({ kind: "path", directory: "/tmp/iterm dir" }, true);
  assert.deepEqual(args, ["/tmp/iterm dir"]);
  assert.match(script, /on run argv/);
  assert.match(script, /set pathList to quoted form of \(item 1 of argv\)/);
  assert.doesNotMatch(script, /\/tmp\/iterm dir/);
  assert.doesNotMatch(script, /create tab with default profile/);
  assert.ok(script.indexOf("create window with default profile") < script.indexOf("activate"));
});

test("buildGhosttyNewWindowAppleScript passes app and directory via argv and creates window before activate", () => {
  const { script, args } = buildGhosttyNewWindowAppleScript("/Applications/Ghostty.app", "/Users/dev/my project");
  assert.deepEqual(args, ["/Applications/Ghostty.app", "/Users/dev/my project"]);
  assert.match(script, /on run argv/);
  assert.match(script, /set appPath to item 1 of argv/);
  assert.match(script, /set targetDir to item 2 of argv/);
  assert.doesNotMatch(script, /\/Users\/dev\/my project/);
  assert.match(script, /set cfg to new surface configuration/);
  assert.match(script, /set initial working directory of cfg to targetDir/);
  assert.ok(script.indexOf("new window with configuration cfg") < script.indexOf("activate"));
});

test("getTerminalLaunchAction keeps existing open() behavior when openInNewWindow is false", () => {
  const app = { path: "/Applications/Warp.app", bundleId: "dev.warp.Warp-Stable" };
  assert.deepEqual(getTerminalLaunchAction("Warp", app, "/tmp/demo", false), {
    type: "open",
    target: "/tmp/demo",
    application: "/Applications/Warp.app",
  });
});

test("getTerminalLaunchAction expands ~/ paths for all terminals", () => {
  const expanded = expandHomeDirectory("~/Projects");
  assert.deepEqual(
    getTerminalLaunchAction("Warp", { path: "/Applications/Warp.app", bundleId: "dev.warp.Warp-Stable" }, "~/Projects", true),
    {
      type: "open",
      target: `warp://action/new_window?path=${encodeURIComponent(expanded)}`,
    },
  );
  const terminalAction = getTerminalLaunchAction(
    "Terminal",
    { path: "/System/Applications/Utilities/Terminal.app", bundleId: "com.apple.Terminal" },
    "~/Projects",
    false,
  );
  assert.deepEqual(terminalAction, {
    type: "open",
    target: expanded,
    application: "/System/Applications/Utilities/Terminal.app",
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
    assert.deepEqual(ghostty.args, ["/Applications/Ghostty.app", dir]);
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
