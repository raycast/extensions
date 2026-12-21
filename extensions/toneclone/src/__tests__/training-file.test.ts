import test from "node:test";
import assert from "node:assert/strict";
import { trainingFile } from "../utils/training-file";
import { MAX_FILE_SIZE } from "../types";

for (const [name, type] of [
  ["sample.PDF", "application/pdf"],
  ["sample.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ["sample.markdown", "text/markdown"],
]) {
  test(`training preserves ${name} bytes and its upload content type`, async () => {
    const bytes = new Uint8Array([0, 10, 13, 128, 255]);
    const file = trainingFile(`/tmp/${name}`, bytes);
    assert.equal(file.name, name);
    assert.equal(file.type, type);
    assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes);
  });
}

test("training rejects RTF and extensionless files before upload", () => {
  assert.throws(() => trainingFile("sample.rtf", new Uint8Array()), /not supported/);
  assert.throws(() => trainingFile("sample", new Uint8Array()), /not supported/);
});

test("training accepts the size boundary and rejects one byte over", () => {
  assert.equal(trainingFile("sample.txt", new Uint8Array(MAX_FILE_SIZE)).size, MAX_FILE_SIZE);
  assert.throws(() => trainingFile("sample.txt", new Uint8Array(MAX_FILE_SIZE + 1)), /exceeds maximum/);
});

import { mkdtemp, writeFile, truncate, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readTrainingFile } from "../utils/training-file";
test("training reads a bounded regular file and rejects oversized sparse files", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "tc-upload-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "sample.txt");
  await writeFile(path, "A writing sample.");
  assert.equal(await (await readTrainingFile(path)).text(), "A writing sample.");
  await truncate(path, MAX_FILE_SIZE * 10);
  await assert.rejects(readTrainingFile(path), /exceeds maximum/);
  await assert.rejects(readTrainingFile(dir), /regular file/);
});
