import test from "node:test";
import assert from "node:assert/strict";

import { formatCmuxError } from "../src/cmux-error";
import { extractCmuxWorkingDirectory, parseCmuxWorkingDirectory } from "../src/cmux";

test("returns the cwd for the focused workspace", () => {
  const sidebarState = {
    workspaces: [
      { focused: false, cwd: "/tmp/other" },
      { focused: true, cwd: "/tmp/focused" },
    ],
  };

  assert.equal(extractCmuxWorkingDirectory(sidebarState), "/tmp/focused");
});

test("does not return an earlier unfocused workspace directory", () => {
  const sidebarState = {
    workspaces: [
      { active: false, workingDirectory: "/tmp/first" },
      { active: true, workingDirectory: "/tmp/second" },
    ],
  };

  assert.equal(extractCmuxWorkingDirectory(sidebarState), "/tmp/second");
});

test("supports snake_case working directory fields", () => {
  const sidebarState = {
    groups: [
      {
        selected: true,
        meta: {
          working_directory: "/tmp/snake-case",
        },
      },
    ],
  };

  assert.equal(extractCmuxWorkingDirectory(sidebarState), "/tmp/snake-case");
});

test("supports explicit focused working directory fields", () => {
  const sidebarState = {
    window: {
      focused_cwd: "/tmp/explicit",
      workspaces: [{ focused: false, cwd: "/tmp/other" }],
    },
  };

  assert.equal(extractCmuxWorkingDirectory(sidebarState), "/tmp/explicit");
});

test("throws when no focused or active workspace is present", () => {
  const sidebarState = {
    workspaces: [{ cwd: "/tmp/only" }],
  };

  assert.throws(
    () => extractCmuxWorkingDirectory(sidebarState),
    /cmux did not return a focused workspace with a working directory/,
  );
});

test("throws when the focused workspace has no working directory", () => {
  const sidebarState = {
    workspaces: [
      { focused: true, title: "missing cwd" },
      { focused: false, cwd: "/tmp/other" },
    ],
  };

  assert.throws(
    () => extractCmuxWorkingDirectory(sidebarState),
    /cmux did not return a focused workspace with a working directory/,
  );
});

test("formats cmux broken pipe socket errors", () => {
  assert.match(
    formatCmuxError("Error: Failed to write to socket (Broken pipe, errno 32)"),
    /Unable to reach cmux over its automation socket/,
  );
});

test("prefers the focused pane in plain output and keeps spaces and equals signs", () => {
  assert.equal(parseCmuxWorkingDirectory("tab=1\r\ncwd=/other\r\nfocused_cwd=/a b/c=d"), "/a b/c=d");
  assert.equal(parseCmuxWorkingDirectory("cwd=/project\nfocused_cwd="), "/project");
  assert.throws(() => parseCmuxWorkingDirectory("tab=1"));
});

test("still accepts structured sidebar output", () => {
  assert.equal(parseCmuxWorkingDirectory('{"focused_cwd":"/project"}'), "/project");
});
