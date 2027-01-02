/**
 * Real-filesystem and revision-guard tests for stale revision aborts
 * and concurrent guarded write serialization in `writeZshrcFile`.
 */

import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { computeContentRevision } from "../lib/parse-zshrc";
import { computeDeletedContent, ScopedTargetError } from "../lib/edit-item-write";
import { writeZshrcFile } from "../lib/zsh";
import { aliasConfig } from "../edit-alias";

describe("stale revision abort and filesystem write guard", () => {
  it("aborts without writing when file changed on disk and returns fresh candidates + revision", () => {
    const original = ["# [Git]", "alias gs='git status'", "alias gs='git stash'"].join("\n");
    const modifiedOnDisk = ["# added comment at top", "# [Git]", "alias gs='git status'", "alias gs='git stash'"].join(
      "\n",
    );
    const staleRev = computeContentRevision(original);
    const freshRev = computeContentRevision(modifiedOnDisk);

    let caught: unknown;
    try {
      computeDeletedContent(modifiedOnDisk, {
        config: aliasConfig,
        existingKey: "gs",
        sectionLabel: "Git",
        lineNumber: 2,
        expectedRevision: staleRev,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ScopedTargetError);
    const err = caught as ScopedTargetError;
    expect(err.reason).toBe("stale");
    expect(err.currentRevision).toBe(freshRev);
    expect(err.candidates).toEqual([
      { lineNumber: 3, section: "Git", rawLine: "alias gs='git status'" },
      { lineNumber: 4, section: "Git", rawLine: "alias gs='git stash'" },
    ]);
  });

  it("real writeZshrcFile aborts if the file changed on disk before committing expectedRevision", async () => {
    const tempHome = mkdtempSync(join(tmpdir(), "zshrc-rev-guard-"));
    const origHome = process.env["HOME"];
    try {
      process.env["HOME"] = tempHome;
      const rcPath = join(tempHome, ".zshrc");
      const initial = "alias gs='v1'\n";
      const externalEdit = "alias gs='external-v2'\n";
      writeFileSync(rcPath, initial, "utf8");
      const initialRev = computeContentRevision(initial);

      // Simulate an external edit arriving before writeZshrcFile commits
      writeFileSync(rcPath, externalEdit, "utf8");

      await expect(writeZshrcFile("alias gs='stale-write'\n", { expectedRevision: initialRev })).rejects.toThrow(
        /changed on disk/i,
      );

      // External edit must remain completely intact on disk
      expect(readFileSync(rcPath, "utf8")).toBe(externalEdit);

      // Matching expectedRevision succeeds cleanly on real filesystem
      const externalRev = computeContentRevision(externalEdit);
      await writeZshrcFile("alias gs='clean-v3'\n", { expectedRevision: externalRev });
      expect(readFileSync(rcPath, "utf8")).toBe("alias gs='clean-v3'\n");
    } finally {
      if (origHome === undefined) {
        delete process.env["HOME"];
      } else {
        process.env["HOME"] = origHome;
      }
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it("serializes concurrent guarded writeZshrcFile calls per canonical path so only one wins", async () => {
    const tempHome = mkdtempSync(join(tmpdir(), "zshrc-concurrent-rev-"));
    const origHome = process.env["HOME"];
    process.env["HOME"] = tempHome;
    const rcPath = join(tempHome, ".zshrc");
    const initial = "# [Git]\nalias gs='initial'\n";
    writeFileSync(rcPath, initial, "utf8");
    const initialRev = computeContentRevision(initial);

    try {
      const [first, second] = await Promise.allSettled([
        writeZshrcFile("# [Git]\nalias gs='writer-1'\n", { expectedRevision: initialRev }),
        writeZshrcFile("# [Git]\nalias gs='writer-2'\n", { expectedRevision: initialRev }),
      ]);

      const fulfilled = [first, second].filter((r) => r.status === "fulfilled");
      const rejected = [first, second].filter((r) => r.status === "rejected");
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      const expectedWinner = first.status === "fulfilled" ? "writer-1" : "writer-2";
      expect(readFileSync(rcPath, "utf8")).toBe(`# [Git]\nalias gs='${expectedWinner}'\n`);
      expect(readFileSync(`${rcPath}.bak`, "utf8")).toBe(initial);
    } finally {
      if (origHome === undefined) {
        delete process.env["HOME"];
      } else {
        process.env["HOME"] = origHome;
      }
      rmSync(tempHome, { recursive: true, force: true });
    }
  });
});
