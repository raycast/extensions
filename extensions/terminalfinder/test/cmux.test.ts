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
      workspaces: [
        { focused: false, cwd: "/tmp/other" },
      ],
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

test("reads focused_cwd from key=value output, even after cwd and with = in the path", () => {
  const output = [
    "tab=17E6141A-69EB-4935-8B8C-34522888D12D",
    "color=none",
    "cwd=/tmp/other",
    "focused_cwd=/tmp/builds/release = 2",
    "ports=none",
  ].join("\n");

  assert.equal(parseCmuxWorkingDirectory(output), "/tmp/builds/release = 2");
});

test("falls back to cwd when key=value output has no focused_cwd path", () => {
  assert.equal(parseCmuxWorkingDirectory("tab=1\ncwd=/tmp/only\nfocused_cwd=none"), "/tmp/only");
});

test("still reads JSON output", () => {
  const output = JSON.stringify({ cwd: "/tmp/other", focused_cwd: "/tmp/focused" });

  assert.equal(parseCmuxWorkingDirectory(output), "/tmp/focused");
});

test("throws when key=value output has no working directory", () => {
  assert.throws(
    () => parseCmuxWorkingDirectory("tab=1\ncolor=none"),
    /cmux did not return a focused workspace with a working directory/,
  );
});
