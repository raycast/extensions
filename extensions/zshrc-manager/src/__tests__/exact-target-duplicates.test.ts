/**
 * Tests for same-section duplicate alias/export edits, deletes, moves,
 * and wrong-sibling refusal (zero cross-section fallback).
 */

import { describe, it, expect } from "vitest";
import { computeContentRevision } from "../lib/parse-zshrc";
import { computeDeletedContent, computeUpdatedContent } from "../lib/edit-item-write";
import { replaceFirstScoped } from "../lib/scoped-replace";
import { aliasConfig } from "../edit-alias";
import { exportConfig } from "../edit-export";

describe("same-section duplicate targeting and wrong-sibling refusal", () => {
  const content = [
    "# [Git]",
    "alias gs='git status'",
    "alias gs='git stash'",
    "# [Env]",
    'export API_KEY="example-first-value"',
    'export API_KEY="example-second-value"',
  ].join("\n");
  const rev = computeContentRevision(content);

  it("edits the first or second same-section alias without touching its duplicate", () => {
    const editFirst = computeUpdatedContent(content, {
      config: aliasConfig,
      key: "gs",
      value: "git status -sb",
      targetSection: "Git",
      isEditing: true,
      existingKey: "gs",
      originalSection: "Git",
      sectionOccurrence: 0,
      lineNumber: 2,
      expectedRevision: rev,
    });
    expect(editFirst).toContain("alias gs='git status -sb'\nalias gs='git stash'");

    const editSecond = computeUpdatedContent(content, {
      config: aliasConfig,
      key: "gs",
      value: "git stash list",
      targetSection: "Git",
      isEditing: true,
      existingKey: "gs",
      originalSection: "Git",
      sectionOccurrence: 0,
      lineNumber: 3,
      expectedRevision: rev,
    });
    expect(editSecond).toContain("alias gs='git status'\nalias gs='git stash list'");
  });

  it("deletes the first or second same-section alias and export in either order", () => {
    const delFirstAlias = computeDeletedContent(content, {
      config: aliasConfig,
      existingKey: "gs",
      sectionLabel: "Git",
      lineNumber: 2,
      expectedRevision: rev,
    });
    expect(delFirstAlias).not.toContain("git status");
    expect(delFirstAlias).toContain("alias gs='git stash'");

    const delSecondAlias = computeDeletedContent(content, {
      config: aliasConfig,
      existingKey: "gs",
      sectionLabel: "Git",
      lineNumber: 3,
      expectedRevision: rev,
    });
    expect(delSecondAlias).toContain("alias gs='git status'");
    expect(delSecondAlias).not.toContain("git stash");

    const delSecondExport = computeDeletedContent(content, {
      config: exportConfig,
      existingKey: "API_KEY",
      sectionLabel: "Env",
      lineNumber: 6,
      expectedRevision: rev,
    });
    expect(delSecondExport).toContain('export API_KEY="example-first-value"');
    expect(delSecondExport).not.toContain("example-second-value");
  });

  it("moves the selected same-section duplicate to another section cleanly", () => {
    const movedSecond = computeUpdatedContent(content, {
      config: aliasConfig,
      key: "gs",
      value: "git stash",
      targetSection: "Env",
      isEditing: true,
      existingKey: "gs",
      originalSection: "Git",
      lineNumber: 3,
      expectedRevision: rev,
    });
    expect(movedSecond).toContain("# [Git]\nalias gs='git status'\n# [Env]");
    expect(movedSecond.endsWith("alias gs='git stash'")).toBe(true);
  });

  it("never falls through to a namesake in another section when the targeted line is unsupported or missing", () => {
    const unsupportedContent = [
      "# [Section A]",
      "alias foo='echo #tag'",
      "# [Section B]",
      "alias foo='safe namesake'",
    ].join("\n");
    const unsupportedRev = computeContentRevision(unsupportedContent);

    // Exact-line target on unsupported line in Section A fails closed as unsupported
    expect(() =>
      computeDeletedContent(unsupportedContent, {
        config: aliasConfig,
        existingKey: "foo",
        sectionLabel: "Section A",
        lineNumber: 2,
        expectedRevision: unsupportedRev,
      }),
    ).toThrow(/cannot rewrite safely/i);

    // Section-scoped call against an empty or vanished section NEVER falls through to Section B
    const missingInSectionA = ["# [Section A]", "alias bar='1'", "# [Section B]", "alias foo='safe namesake'"].join(
      "\n",
    );
    const res = replaceFirstScoped(
      missingInSectionA,
      "Section A",
      aliasConfig.generatePattern("foo"),
      () => "",
      (line) => aliasConfig.matchesDisplayLine(line, "foo"),
    );
    expect(res.found).toBe(false);
    expect(res.reason).toBe("not-found");
    expect(res.content).toBe(missingInSectionA);

    // Vanished section name also never modifies Section B (returns stale + candidate for chooser)
    const vanishedRes = replaceFirstScoped(
      missingInSectionA,
      "Removed Section",
      aliasConfig.generatePattern("foo"),
      () => "",
      (line) => aliasConfig.matchesDisplayLine(line, "foo"),
    );
    expect(vanishedRes.found).toBe(false);
    expect(vanishedRes.reason).toBe("stale");
    expect(vanishedRes.content).toBe(missingInSectionA);
    expect(vanishedRes.candidates).toHaveLength(1);
  });
});
