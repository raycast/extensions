import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { clipboardExpirationCapability, concealedCopyOptions } from "./clipboard";

function sourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      files.push(...sourceFiles(path));
    } else if (path.endsWith(".ts") || path.endsWith(".tsx")) {
      files.push(path);
    }
  }
  return files;
}

test("clipboard expiration is unsupported and copying stays concealed", () => {
  const capability = clipboardExpirationCapability();
  assert.equal(capability.supported, false);
  assert.match(capability.reason, /cannot be guaranteed/);
  assert.deepEqual(concealedCopyOptions(), { concealed: true });
  const forbidden = ["Clipboard", "clear"].join(".");
  const root = join(__dirname, "../src");
  const offenders = sourceFiles(root).filter((file) => readFileSync(file, "utf8").includes(forbidden));
  assert.deepEqual(offenders, []);
});
