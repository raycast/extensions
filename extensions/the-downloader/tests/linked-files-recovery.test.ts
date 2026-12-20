// tests/linked-files-recovery.test.ts
import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// What `onWritten` had heard of when each download began: the network download is replaced, as it needs the network.
const heardAtStart: string[][] = [];
const heard: string[] = [];
vi.mock("../src/lib/safe-fetch", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  safeDownload: async (_url: string, filePath: string) => {
    heardAtStart.push([...heard]);
    fs.writeFileSync(filePath, "x");
    return { url: _url, contentType: "application/pdf", bytes: 1 };
  },
}));

const { saveLinkedFiles } = await import("../src/lib/linked-files");

describe("saveLinkedFiles", () => {
  it("reports each file before its download starts, once", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "linked-files-"));
    const written: string[] = [];
    await saveLinkedFiles(
      [
        { url: "https://e.com/a.pdf", name: "a.pdf", label: "" },
        { url: "https://e.com/b.pdf", name: "b.pdf", label: "" },
      ],
      dir,
      { written, onWritten: (file) => heard.push(file) },
    );
    const a = path.resolve(dir, "a.pdf");
    const b = path.resolve(dir, "b.pdf");
    expect(heardAtStart).toEqual([[a], [a, b]]);
    expect(heard).toEqual([a, b]);
    expect(written).toEqual([path.join(dir, "a.pdf"), path.join(dir, "b.pdf")]);
  });
});
