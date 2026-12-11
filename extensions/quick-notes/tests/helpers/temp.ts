import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";

const created: string[] = [];

after(() => {
  for (const dir of created) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/** A fresh folder that is removed when the test file finishes. */
export const tempDir = (label = "test"): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `quick-notes-${label}-`));
  created.push(dir);
  return dir;
};
