import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { invoiceFileName, saveFile } from "@/utils/files";

test("an invoice number becomes a name that is safe for a file", () => {
  assert.equal(invoiceFileName({ uuid: "u-1", number: "FV 1/12/2026" }), "Faktura FV 1-12-2026.pdf");
  assert.equal(invoiceFileName({ uuid: "u-1", number: "../a:b\\c" }), "Faktura ..-a-b-c.pdf");
  assert.equal(invoiceFileName({ uuid: "u-1", number: null }), "Faktura u-1.pdf");
});

test("saving never overwrites a file that is already there", async (t) => {
  const folder = await mkdtemp(path.join(tmpdir(), "infakt-"));
  t.after(() => rm(folder, { recursive: true }));

  const first = await saveFile(folder, "Faktura 1.pdf", Buffer.from("a"));
  const second = await saveFile(folder, "Faktura 1.pdf", Buffer.from("b"));

  assert.equal(path.basename(first), "Faktura 1.pdf");
  assert.equal(path.basename(second), "Faktura 1 (1).pdf");
  assert.equal(await readFile(first, "utf8"), "a");
  assert.equal(await readFile(second, "utf8"), "b");
});
