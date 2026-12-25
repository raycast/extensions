const assert = require("node:assert/strict");
const path = require("node:path");
const { promisify } = require("node:util");
const { test } = require("node:test");
const { loadTypescript } = require("./load-typescript.cjs");

function setup(run = async () => ({ stdout: "qpdf version 12.4.2\n" })) {
  const execFile = () => {};
  execFile[promisify.custom] = run;
  const rootsRead = [];
  const library = loadTypescript("src/lib/qpdf-path.ts", {
    child_process: { execFile },
    "fs/promises": {
      readdir: async (root) => {
        rootsRead.push(root);
        return ["qpdf 9.1.0", "qpdf 12.3.2", "Another App"].map((name) => ({ name, isDirectory: () => true }));
      },
    },
  });
  return { ...library, rootsRead };
}

test("macOS detection checks both Homebrew prefixes and PATH", async () => {
  const library = setup();
  const candidates = await library.getQpdfCandidates("darwin", {});
  assert.ok(candidates.includes("/opt/homebrew/bin/qpdf"));
  assert.ok(candidates.includes("/usr/local/bin/qpdf"));
  assert.ok(candidates.includes("qpdf"));
  assert.deepEqual(library.rootsRead, []);
});

test("Windows detection finds versioned installers, alternate drives, and package manager links", async () => {
  const library = setup();
  const candidates = await library.getQpdfCandidates("win32", {
    ProgramFiles: "D:\\Programs",
    LOCALAPPDATA: "C:\\Users\\Test\\AppData\\Local",
    USERPROFILE: "C:\\Users\\Test",
  });
  const recent = "D:\\Programs\\qpdf 12.3.2\\bin\\qpdf.exe";
  const older = "D:\\Programs\\qpdf 9.1.0\\bin\\qpdf.exe";
  assert.ok(candidates.includes("D:\\Programs\\qpdf\\bin\\qpdf.exe"));
  assert.ok(candidates.indexOf(recent) >= 0);
  assert.ok(candidates.indexOf(recent) < candidates.indexOf(older));
  assert.ok(candidates.some((item) => item.includes("WinGet\\Links\\qpdf.exe")));
  assert.ok(candidates.some((item) => item.includes("scoop\\apps\\qpdf\\current\\bin\\qpdf.exe")));
  assert.equal(candidates.at(-1), "qpdf.exe");
});

test("a quoted custom executable is used directly without a shell", async () => {
  const calls = [];
  const library = setup(async (...args) => {
    calls.push(args);
    return { stdout: "qpdf version 12.4.2" };
  });
  const executable = path.resolve("/tmp", "Custom folder", "qpdf");
  assert.equal(await library.resolveQpdfPath(` "${executable}" `), executable);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], executable);
  assert.deepEqual(calls[0][1], ["--version"]);
  assert.equal(calls[0][2].windowsHide, true);
  assert.equal(calls[0][2].shell, undefined);
  assert.deepEqual(library.rootsRead, []);
});

test("an invalid custom path is reported instead of silently falling back", async () => {
  const library = setup(async () => {
    throw new Error("ENOENT");
  });
  await assert.rejects(library.resolveQpdfPath("/missing/qpdf"), (error) => {
    assert.ok(error instanceof library.QpdfNotFoundError);
    assert.equal(error.isCustomPath, true);
    return true;
  });
});

test("automatic detection skips executables that fail validation", async () => {
  let attempts = 0;
  const library = setup(async () => ({ stdout: ++attempts === 1 ? "some other executable" : "qpdf version 12.4.2" }));
  assert.equal(await library.resolveQpdfPath(), "/usr/local/bin/qpdf");
  assert.equal(attempts, 2);
});

test("missing qpdf and platform-specific installation instructions are exposed", async () => {
  const library = setup(async () => {
    throw new Error("ENOENT");
  });
  await assert.rejects(
    library.resolveQpdfPath(),
    (error) => error instanceof library.QpdfNotFoundError && !error.isCustomPath,
  );
  assert.equal(library.getQpdfInstallInfo("darwin").command, "brew install qpdf");
  assert.equal(library.getQpdfInstallInfo("win32").command, "winget install --id QPDF.QPDF --exact");
});
