import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { backupFileName } from "../../src/lib/backup";

describe("backupFileName", () => {
  const day = new Date(2026, 0, 5, 9, 30);
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "vorssaint-backup-"));
  });
  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it("dates the file with zero-padded month and day", () => {
    expect(backupFileName(directory, day)).toBe("Vorssaint Settings 2026-01-05.plist");
  });

  it("numbers the name instead of reusing an existing file", () => {
    writeFileSync(join(directory, "Vorssaint Settings 2026-01-05.plist"), "");
    expect(backupFileName(directory, day)).toBe(
      "Vorssaint Settings 2026-01-05 (2).plist",
    );
    writeFileSync(join(directory, "Vorssaint Settings 2026-01-05 (2).plist"), "");
    expect(backupFileName(directory, day)).toBe(
      "Vorssaint Settings 2026-01-05 (3).plist",
    );
  });
});
