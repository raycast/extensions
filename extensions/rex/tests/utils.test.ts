import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildNewSessionScript,
  buildOpenFoldersScript,
  FRONTMOST_FINDER_FOLDER_SCRIPT,
  isAppleEventPermissionError,
  REX_BUNDLE_ID,
  runAppleScript,
} from "../src/utils/applescript.ts";
import { normalizeSessionName, resolveDirectories, selectTargetDirectories } from "../src/utils/paths.ts";

describe("normalizeSessionName", () => {
  it("returns undefined for empty or whitespace-only values", () => {
    assert.equal(normalizeSessionName(undefined), undefined);
    assert.equal(normalizeSessionName(""), undefined);
    assert.equal(normalizeSessionName("   \t\n  "), undefined);
  });

  it("trims valid session names", () => {
    assert.equal(normalizeSessionName("  api-work  "), "api-work");
    assert.equal(normalizeSessionName("-dash-name"), "-dash-name");
  });
});

describe("resolveDirectories", () => {
  it("keeps directories, maps files to parent directories, and deduplicates in order", () => {
    const dirSet = new Set(["/tmp/project-a", "/tmp/project-b"]);
    const result = resolveDirectories(
      ["/tmp/project-a", "/tmp/project-a/index.ts", "/tmp/project-b/README.md", "/tmp/project-b", "   ", ""],
      (targetPath) => dirSet.has(targetPath),
    );

    assert.deepEqual(result, ["/tmp/project-a", "/tmp/project-b"]);
  });

  it("skips non-existent paths when using default filesystem check", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "raycast-rex-test-"));
    const tmpFile = path.join(tmpDir, "sample.txt");
    fs.writeFileSync(tmpFile, "hello");

    try {
      const result = resolveDirectories([tmpFile, tmpDir, path.join(tmpDir, "does-not-exist")]);
      assert.deepEqual(result, [path.resolve(tmpDir)]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("selectTargetDirectories", () => {
  const dirSet = new Set(["/tmp/project-a", "/tmp/finder-window"]);
  const isDir = (targetPath: string) => dirSet.has(targetPath);

  it("prefers Finder selection over frontmost window and home fallback", () => {
    const result = selectTargetDirectories(["/tmp/project-a/index.ts"], "/tmp/finder-window", "/Users/demo", isDir);
    assert.deepEqual(result, ["/tmp/project-a"]);
  });

  it("falls back to frontmost Finder window when selection is empty", () => {
    const result = selectTargetDirectories([], "/tmp/finder-window", "/Users/demo", isDir);
    assert.deepEqual(result, ["/tmp/finder-window"]);
  });

  it("falls back to home directory when both selection and Finder window are empty or invalid", () => {
    assert.deepEqual(selectTargetDirectories([], undefined, "/Users/demo", isDir), ["/Users/demo"]);
    assert.deepEqual(selectTargetDirectories(["   "], "", "/Users/demo", isDir), ["/Users/demo"]);
    assert.deepEqual(
      selectTargetDirectories(["/definitely-not-existing/a"], "/definitely-not-existing/b", "/Users/demo"),
      ["/Users/demo"],
    );
  });
});

describe("AppleScript builders", () => {
  it("builds unnamed and named new session scripts", () => {
    const unnamed = buildNewSessionScript(false);
    assert.match(unnamed, new RegExp(`tell application id "${REX_BUNDLE_ID}"`));
    assert.match(unnamed, /\bnew session\b/);
    assert.doesNotMatch(unnamed, /\bon run argv\b/);

    const named = buildNewSessionScript(true);
    assert.match(named, /\bon run argv\b/);
    assert.match(named, /\bnew session named sessionName\b/);
  });

  it("builds open scripts for tab and session modes", () => {
    const tabScript = buildOpenFoldersScript("tab");
    assert.match(tabScript, /\bopen folderFiles\b/);
    assert.match(tabScript, /\bPOSIX file\b/);

    const sessionScript = buildOpenFoldersScript("session");
    assert.match(sessionScript, /\bnew session at \(contents of f\)/);
    assert.match(sessionScript, /\bPOSIX file\b/);
  });

  it("passes argv safely including values starting with a dash", async () => {
    const output = await runAppleScript("on run argv\nreturn item 1 of argv\nend run", ["-session-name"]);
    assert.equal(output, "-session-name");
  });

  it("compiles all generated AppleScripts cleanly with osacompile", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "raycast-rex-osa-"));
    const scripts = [
      buildNewSessionScript(false),
      buildNewSessionScript(true),
      buildOpenFoldersScript("tab"),
      buildOpenFoldersScript("session"),
      FRONTMOST_FINDER_FOLDER_SCRIPT,
    ];

    try {
      scripts.forEach((script, index) => {
        const outFile = path.join(tmpDir, `script-${index}.scpt`);
        execFileSync("osacompile", ["-o", outFile, "-e", script]);
        assert.equal(fs.existsSync(outFile), true);
      });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("isAppleEventPermissionError", () => {
  it("detects -1743 error codes in message or stderr", () => {
    assert.equal(
      isAppleEventPermissionError(
        new Error("Command failed: osascript\nexecution error: Not authorized to send Apple events to Finder. (-1743)"),
      ),
      true,
    );
    assert.equal(
      isAppleEventPermissionError({
        message: "Command failed",
        stderr: "Not authorized to send Apple events to Finder.",
      }),
      true,
    );
  });

  it("ignores non-permission AppleScript errors", () => {
    assert.equal(isAppleEventPermissionError(new Error("Application isn’t running. (-600)")), false);
    assert.equal(isAppleEventPermissionError("random error"), false);
  });
});
