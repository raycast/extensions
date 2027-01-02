/**
 * Tests for exact 1-based physical line mapping across sections,
 * merged Unlabeled chunks, and legacy cached sections without lineMap.
 */

import { describe, it, expect } from "vitest";
import { computeContentRevision, resolvePhysicalLine, toLogicalSections } from "../lib/parse-zshrc";
import { createSearchResults } from "../lib/search-results";
import { computeDeletedContent } from "../lib/edit-item-write";
import { aliasConfig } from "../edit-alias";

describe("exact-line physical line mapping", () => {
  it("preserves exact 1-based physical line numbers and file revision across merged Unlabeled chunks", () => {
    const content = [
      "alias gs='first unlabeled'",
      "# --- Empty --- #",
      "# --- End Empty --- #",
      "alias gs='second unlabeled'",
      "# [Git]",
      "alias gs='git status'",
      "alias gs='git stash'",
    ].join("\n");

    const sections = toLogicalSections(content);
    const rev = computeContentRevision(content);
    const results = createSearchResults(sections);
    const gsResults = results.filter((r) => r.type === "alias" && r.name === "gs");

    expect(gsResults.map((r) => ({ section: r.section, line: r.lineNumber, value: r.value }))).toEqual([
      { section: "Unlabeled", line: 1, value: "first unlabeled" },
      { section: "Unlabeled", line: 4, value: "second unlabeled" },
      { section: "Git", line: 6, value: "git status" },
      { section: "Git", line: 7, value: "git stash" },
    ]);
    for (const item of gsResults) {
      expect(item.fileRevision).toBe(rev);
    }

    // Direct resolvePhysicalLine verification on the merged Unlabeled section
    const unlabeled = sections.find((s) => s.label === "Unlabeled")!;
    expect(resolvePhysicalLine(unlabeled, 1)).toBe(1);
    expect(resolvePhysicalLine(unlabeled, 2)).toBe(4);
  });

  it("keeps exact lineMap alignment even after merging two consecutive blank Unlabeled chunks", () => {
    const content = [
      "# --- A --- #",
      "# --- End A --- #",
      "",
      "# --- B --- #",
      "# --- End B --- #",
      "",
      "alias gs='first'",
      "alias gs='second'",
    ].join("\n");

    const sections = toLogicalSections(content);
    const rev = computeContentRevision(content);
    const gsResults = createSearchResults(sections).filter((r) => r.type === "alias" && r.name === "gs");

    expect(gsResults.map((r) => ({ line: r.lineNumber, value: r.value }))).toEqual([
      { line: 7, value: "first" },
      { line: 8, value: "second" },
    ]);

    // Selecting line 7 must delete line 7, leaving line 8 untouched
    const afterDelete = computeDeletedContent(content, {
      config: aliasConfig,
      existingKey: "gs",
      sectionLabel: "Unlabeled",
      lineNumber: gsResults[0]!.lineNumber,
      expectedRevision: rev,
    });
    expect(afterDelete).not.toContain("alias gs='first'");
    expect(afterDelete).toContain("alias gs='second'");
  });

  it("never fabricates a physical line number for legacy cached sections lacking lineMap/revision", () => {
    const legacyMergedUnlabeled = {
      label: "Unlabeled",
      startLine: 1,
      endLine: 8,
      content: "alias gs='first'\nalias gs='second'",
      aliasCount: 2,
      exportCount: 0,
      evalCount: 0,
      setoptCount: 0,
      pluginCount: 0,
      functionCount: 0,
      sourceCount: 0,
      autoloadCount: 0,
      fpathCount: 0,
      pathCount: 0,
      themeCount: 0,
      completionCount: 0,
      historyCount: 0,
      keybindingCount: 0,
      otherCount: 0,
    };
    expect(resolvePhysicalLine(legacyMergedUnlabeled, 2)).toBeUndefined();
    const results = createSearchResults([legacyMergedUnlabeled]);
    expect(results.every((r) => r.lineNumber === undefined && r.fileRevision === undefined)).toBe(true);
  });
});
