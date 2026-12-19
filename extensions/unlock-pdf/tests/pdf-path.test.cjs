const assert = require("node:assert/strict");
const { promisify } = require("node:util");
const { test } = require("node:test");
const { loadTypescript } = require("./load-typescript.cjs");

test("macOS uses selected Finder PDFs and skips other files", async () => {
  const library = loadTypescript(
    "src/lib/pdf-path.ts",
    {
      "@raycast/api": { getSelectedFinderItems: async () => [{ path: "/tmp/Bank.PDF" }, { path: "/tmp/notes.txt" }] },
      "@raycast/utils": {
        runAppleScript: async () => {
          throw new Error("Should not open picker");
        },
      },
    },
    { platform: "darwin" },
  );
  assert.deepEqual(await library.resolvePdfPaths(), ["/tmp/Bank.PDF"]);
});

test("macOS falls back to its picker when Finder selection is unavailable", async () => {
  const library = loadTypescript(
    "src/lib/pdf-path.ts",
    {
      "@raycast/api": {
        getSelectedFinderItems: async () => {
          throw new Error("Not in Finder");
        },
      },
      "@raycast/utils": { runAppleScript: async () => "/tmp/Bank.pdf\n/tmp/Tax.pdf\n" },
    },
    { platform: "darwin" },
  );
  assert.deepEqual(await library.resolvePdfPaths(), ["/tmp/Bank.pdf", "/tmp/Tax.pdf"]);
});

test("Windows opens a native multi-file dialog and preserves Unicode paths", async () => {
  const execFile = () => {};
  execFile[promisify.custom] = async (executable, args, options) => {
    assert.equal(executable, "D:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
    assert.ok(args.includes("-STA"));
    assert.match(Buffer.from(args.at(-1), "base64").toString("utf16le"), /OpenFileDialog/);
    assert.equal(options.windowsHide, true);
    return { stdout: JSON.stringify(["C:\\資料\\Bank statement.PDF", "C:\\資料\\Tax.pdf"]) };
  };
  const library = loadTypescript(
    "src/lib/pdf-path.ts",
    {
      "@raycast/api": {
        getSelectedFinderItems: async () => {
          throw new Error("Finder must not be called on Windows");
        },
      },
      "@raycast/utils": {},
      child_process: { execFile },
    },
    { platform: "win32", env: { SystemRoot: "D:\\Windows" } },
  );
  assert.deepEqual(await library.resolvePdfPaths(), ["C:\\資料\\Bank statement.PDF", "C:\\資料\\Tax.pdf"]);
});

test("cancelling a Windows picker returns no files", async () => {
  const execFile = () => {};
  execFile[promisify.custom] = async () => ({ stdout: "[]\r\n" });
  const library = loadTypescript(
    "src/lib/pdf-path.ts",
    {
      "@raycast/api": {},
      "@raycast/utils": {},
      child_process: { execFile },
    },
    { platform: "win32", env: {} },
  );
  assert.deepEqual(await library.resolvePdfPaths(), []);
});
