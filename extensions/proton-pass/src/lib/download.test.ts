import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { safeFileName, saveDownload } from "./download";

function withFolder(run: (folder: string) => Promise<void>) {
  return async () => {
    const folder = mkdtempSync(join(tmpdir(), "proton-pass-download-"));
    try {
      await run(folder);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  };
}

test("a downloaded file keeps its name, without what could take it out of its folder", () => {
  assert.equal(safeFileName("passport.pdf"), "passport.pdf");
  assert.equal(safeFileName("Tax return 2025 (signed).pdf"), "Tax return 2025 (signed).pdf");
  assert.equal(safeFileName("../../.ssh/authorized_keys"), ".._.._.ssh_authorized_keys");
  assert.equal(safeFileName("..\\..\\startup.bat"), ".._.._startup.bat");
  assert.equal(safeFileName("/etc/hosts"), "_etc_hosts");
  // What Windows refuses in a file name, and control characters.
  assert.equal(safeFileName('a:b*c?d"e<f>g|h.txt'), "a_b_c_d_e_f_g_h.txt");
  assert.equal(safeFileName("line\nbreak\u0000.txt"), "line_break_.txt");
  for (const name of ["", "  ", ".", ".."]) assert.equal(safeFileName(name), "Attachment");
});

test(
  "a download takes a name no file has yet, and leaves the files that are there alone",
  withFolder(async (folder) => {
    const write = (text: string) => async (path: string) => {
      // The file is there already, empty: its name is taken before the download starts.
      assert.equal(readFileSync(path, "utf8"), "");
      writeFileSync(path, text);
    };
    assert.equal(await saveDownload(folder, "passport.pdf", write("first")), join(folder, "passport.pdf"));
    assert.equal(await saveDownload(folder, "passport.pdf", write("second")), join(folder, "passport 2.pdf"));
    assert.equal(await saveDownload(folder, "passport.pdf", write("third")), join(folder, "passport 3.pdf"));
    assert.equal(await saveDownload(folder, "README", write("fourth")), join(folder, "README"));
    assert.equal(await saveDownload(folder, "README", write("fifth")), join(folder, "README 2"));
    assert.deepEqual(
      readdirSync(folder)
        .sort()
        .map((name) => `${name}: ${readFileSync(join(folder, name), "utf8")}`),
      ["README: fourth", "README 2: fifth", "passport 2.pdf: second", "passport 3.pdf: third", "passport.pdf: first"],
    );
  }),
);

test(
  "two downloads of the same file at once each get their own",
  withFolder(async (folder) => {
    const paths = await Promise.all(
      ["a", "b", "c"].map((text) => saveDownload(folder, "contract.pdf", async (path) => writeFileSync(path, text))),
    );
    assert.equal(new Set(paths).size, 3);
    assert.deepEqual(readdirSync(folder).sort(), ["contract 2.pdf", "contract 3.pdf", "contract.pdf"]);
  }),
);

test(
  "a download that fails leaves no file behind, and still none of the others is touched",
  withFolder(async (folder) => {
    writeFileSync(join(folder, "passport.pdf"), "kept");
    await assert.rejects(
      saveDownload(folder, "passport.pdf", async (path) => {
        writeFileSync(path, "PARTIAL");
        throw new Error("Offline");
      }),
      /Offline/,
    );
    assert.deepEqual(readdirSync(folder), ["passport.pdf"]);
    assert.equal(readFileSync(join(folder, "passport.pdf"), "utf8"), "kept");
  }),
);

test(
  "a download stays in its folder whatever the file is called, and the folder is created when missing",
  withFolder(async (folder) => {
    const downloads = join(folder, "Downloads");
    const path = await saveDownload(downloads, "../outside.txt", async (file) => writeFileSync(file, "inside"));
    assert.equal(path, join(downloads, ".._outside.txt"));
    assert.equal(existsSync(join(folder, "outside.txt")), false);
  }),
);
