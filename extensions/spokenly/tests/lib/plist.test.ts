import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readJSONPref, tryReadJSONPref } from "../../src/lib/plist";

describe("Spokenly preferences", () => {
  let dir: string;
  let plistPath: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "spokenly-plist-"));
    plistPath = join(dir, "test.plist");
    execFileSync("/usr/bin/plutil", ["-create", "binary1", plistPath]);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function writeFixture(key: string, value: unknown) {
    const data = Buffer.from(JSON.stringify(value)).toString("base64");
    execFileSync("/usr/bin/plutil", ["-insert", key, "-data", data, plistPath]);
  }

  it("reads a JSON-encoded Data value", () => {
    writeFixture("transcriptionModelID", "parakeetUltra");
    expect(readJSONPref("transcriptionModelID", plistPath)).toBe(
      "parakeetUltra",
    );
  });

  it("reads a dotted key literally", () => {
    const mode = { id: "mode-one", name: "Product Prompt" };
    const envelope = { envelope: { items: [{ value: mode }], tombstones: [] } };
    writeFixture("modes\\.v2", envelope);
    expect(readJSONPref("modes.v2", plistPath)).toEqual(envelope);
  });

  it("rejects a value that is not JSON data", () => {
    execFileSync("/usr/bin/plutil", [
      "-insert",
      "modes\\.v2",
      "-string",
      "other value",
      plistPath,
    ]);
    expect(tryReadJSONPref("modes.v2", plistPath)).toBeNull();
  });

  it("returns null for a missing key", () => {
    expect(tryReadJSONPref("doesNotExist", plistPath)).toBeNull();
  });
});
