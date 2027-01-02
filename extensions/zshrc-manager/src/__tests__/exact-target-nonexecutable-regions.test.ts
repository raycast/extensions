/**
 * Tests for non-executable shell region isolation (heredocs, multiline quotes,
 * subshells, arrays, case arms inside command substitutions, line continuations,
 * and overlong prefixes) across parsing, moves, and exact-line writes.
 */

import { describe, it, expect } from "vitest";
import { computeContentRevision, toLogicalSections } from "../lib/parse-zshrc";
import { parseAliases } from "../utils/parsers";
import { computeDeletedContent, computeUpdatedContent, ScopedTargetError } from "../lib/edit-item-write";
import { findVisibleCandidates, replaceFirstScoped } from "../lib/scoped-replace";
import { aliasConfig } from "../edit-alias";
import { exportConfig } from "../edit-export";

describe("non-executable shell region isolation", () => {
  it("excludes heredoc body lines (including inside $(...)), multiline quotes, and arrays from writes, moves, and candidates", () => {
    const content = [
      "# [Git]",
      'local msg="line1',
      "<<NOT_A_HEREDOC",
      'line2"',
      'local s="$(cat <<EOF',
      "# [Target]",
      "alias gs='inside subshell heredoc'",
      "EOF",
      ')"',
      "plugins=(",
      "  alias gs='inside array'",
      ")",
      "alias gs='real definition'",
    ].join("\n");

    // Multiline quoted `<<NOT_A_HEREDOC` must NOT hide `real definition`;
    // subshell heredoc and array interior must NOT appear as candidates.
    const candidates = findVisibleCandidates(content, (line) => aliasConfig.matchesDisplayLine(line, "gs"));
    expect(candidates).toEqual([{ lineNumber: 13, section: "Git", rawLine: "alias gs='real definition'" }]);

    // Exact-line write targeting inside the subshell heredoc (line 7) must abort as stale
    const rev = computeContentRevision(content);
    const heredocAttempt = replaceFirstScoped(
      content,
      "Git",
      aliasConfig.generatePattern("gs"),
      () => "",
      (line) => aliasConfig.matchesDisplayLine(line, "gs"),
      0,
      { lineNumber: 7, expectedRevision: rev },
    );
    expect(heredocAttempt.found).toBe(false);
    expect(heredocAttempt.reason).toBe("stale");

    // Moving `gs` to `Target` must NOT insert inside the heredoc's `# [Target]` line;
    // it creates a real top-level `# --- Target --- #` section at the end.
    const moved = computeUpdatedContent(content, {
      config: aliasConfig,
      key: "gs",
      value: "real definition",
      targetSection: "Target",
      isEditing: true,
      existingKey: "gs",
      originalSection: "Git",
      lineNumber: 13,
      expectedRevision: rev,
    });
    expect(moved.indexOf("# --- Target --- #\nalias gs='real definition'")).toBeGreaterThan(moved.indexOf(')"'));

    // Successful replacement returns currentRevision matching the rewritten content
    const ok = replaceFirstScoped(
      content,
      "Git",
      aliasConfig.generatePattern("gs"),
      () => "alias gs='updated'",
      (line) => aliasConfig.matchesDisplayLine(line, "gs"),
      0,
      { lineNumber: 13, expectedRevision: rev },
    );
    expect(ok.found).toBe(true);
    expect(ok.currentRevision).toBe(computeContentRevision(ok.content));

    // Multiline `$(` followed by `cat <<EOF` on next line with a literal `"` in the heredoc
    const multilineSubshellHeredoc = [
      'x="$(',
      "cat <<EOF",
      '"',
      "alias inside_hd='never'",
      "EOF",
      ')"',
      'n="$((1 << 2))"',
      'val="$(printf ok # <<EOF',
      ')"',
      'local str="line1',
      "alias inside_str='never'",
      'line2"',
      "alias real_after='ok'",
    ].join("\n");
    expect(parseAliases(multilineSubshellHeredoc)).toEqual([{ name: "real_after", command: "ok" }]);
    const subHdRev = computeContentRevision(multilineSubshellHeredoc);
    const attemptInsideHd = replaceFirstScoped(
      multilineSubshellHeredoc,
      "Unlabeled",
      aliasConfig.generatePattern("inside_hd"),
      () => "",
      (line) => aliasConfig.matchesDisplayLine(line, "inside_hd"),
      0,
      { lineNumber: 4, expectedRevision: subHdRev },
    );
    expect(attemptInsideHd.found).toBe(false);
    expect(attemptInsideHd.reason).toBe("stale");
  });

  it("does not mistake a case arm ')' inside quoted $(...) for the end of $(...)", () => {
    const content = [
      "# [Shell]",
      'x="$(case $y in foo) cat <<EOF',
      '"',
      "alias fake='inside heredoc'",
      "EOF",
      ';; esac)"',
      "alias real='outside heredoc'",
    ].join("\n");

    const sections = toLogicalSections(content);
    const aliases = sections.flatMap((s) => parseAliases(s.content));
    expect(aliases.map((a) => a.name)).toEqual(["real"]);

    const fakeCandidates = findVisibleCandidates(content, (line) => aliasConfig.matchesDisplayLine!(line, "fake"));
    expect(fakeCandidates).toHaveLength(0);

    const rev = computeContentRevision(content);
    expect(() =>
      computeDeletedContent(content, {
        config: aliasConfig,
        existingKey: "fake",
        sectionLabel: "Shell",
        lineNumber: 4,
        expectedRevision: rev,
      }),
    ).toThrow(ScopedTargetError);
  });

  it("treats comments inside unquoted $(# <<EOF) as comments rather than heredoc openers", () => {
    const content = ["# [Shell]", "x=$(# <<EOF", ")", "alias after='still visible'"].join("\n");

    const sections = toLogicalSections(content);
    const aliases = sections.flatMap((s) => parseAliases(s.content));
    expect(aliases.map((a) => a.name)).toEqual(["after"]);
    expect(findVisibleCandidates(content, (line) => aliasConfig.matchesDisplayLine!(line, "after"))).toHaveLength(1);
  });

  it("tracks while/until case, ${#var}, and nested $(foo)#bar inside $(...) without exposing heredocs or subshell headers", () => {
    const whileCaseContent = [
      "# [Shell]",
      'x="$(while case $y in foo) cat <<EOF',
      '"',
      "alias fake='inside while case'",
      "EOF",
      ';; esac; do break; done)"',
      'z="$(until case $y in bar) cat <<END',
      '"',
      "alias fake2='inside until case'",
      "END",
      ';; esac; do break; done)"',
      "alias real='outside'",
    ].join("\n");

    const sections = toLogicalSections(whileCaseContent);
    expect(sections.flatMap((s) => parseAliases(s.content)).map((a) => a.name)).toEqual(["real"]);
    expect(findVisibleCandidates(whileCaseContent, (line) => aliasConfig.matchesDisplayLine!(line, "fake"))).toEqual(
      [],
    );
    expect(findVisibleCandidates(whileCaseContent, (line) => aliasConfig.matchesDisplayLine!(line, "fake2"))).toEqual(
      [],
    );

    // `${#path}` and `$(foo)#bar` must not treat `#` as a comment that swallows `)`
    const paramAndNested = [
      "# [Git]",
      "alias gs='git status'",
      "n=$(echo ${#path})",
      "m=$(echo $(echo ok)#tag)",
      "# [Work]",
      "alias wk='work'",
    ].join("\n");
    const movedAfterParam = computeUpdatedContent(paramAndNested, {
      config: aliasConfig,
      key: "wk",
      value: "work",
      targetSection: "Git",
      isEditing: true,
      existingKey: "wk",
      originalSection: "Work",
      lineNumber: 6,
      expectedRevision: computeContentRevision(paramAndNested),
    });
    expect(movedAfterParam).toContain("m=$(echo $(echo ok)#tag)\nalias wk='work'");

    // Section-like comment inside multiline `$(...)` must NOT become a move insertion target
    const subshellHeader = [
      "# [Git]",
      "alias gs='git status'",
      "x=$(",
      "  # [Inner]",
      "  echo hi",
      ")",
      "# [Work]",
      "alias wk='work'",
    ].join("\n");
    const moved = computeUpdatedContent(subshellHeader, {
      config: aliasConfig,
      key: "wk",
      value: "work",
      targetSection: "Git",
      isEditing: true,
      existingKey: "wk",
      originalSection: "Work",
      lineNumber: 8,
      expectedRevision: computeContentRevision(subshellHeader),
    });
    // `alias wk='work'` must land AFTER the closing `)` of `x=$(...)`, never inside it
    expect(moved).toContain(")\nalias wk='work'\n# [Work]");
  });

  it("refuses partial exact-line edit/delete of multiline array or heredoc openers and protects ordinary multiline arrays from moves", () => {
    const multilineExport = ["# [Env]", "export FOO=(", "  alpha", "  beta", ")", "export FOO='scalar'"].join("\n");
    const rev = computeContentRevision(multilineExport);

    // Exact-line delete on `export FOO=(` (line 2) must fail closed as unsupported instead of leaving orphaned elements
    expect(() =>
      computeDeletedContent(multilineExport, {
        config: exportConfig,
        existingKey: "FOO",
        sectionLabel: "Env",
        lineNumber: 2,
        expectedRevision: rev,
      }),
    ).toThrow(ScopedTargetError);

    // Ordinary array containing a multiline `$(...)` and a `# [Inner]` comment must not absorb moved aliases
    const arrayWithSubshell = [
      "# [Git]",
      "alias gs='git status'",
      "CUSTOM_ARR=(",
      "  $(",
      "    echo hi",
      "  )",
      "  # [Inner]",
      "  bar",
      ")",
      "# [Work]",
      "alias wk='work'",
    ].join("\n");
    const moved = computeUpdatedContent(arrayWithSubshell, {
      config: aliasConfig,
      key: "wk",
      value: "work",
      targetSection: "Git",
      isEditing: true,
      existingKey: "wk",
      originalSection: "Work",
      lineNumber: 11,
      expectedRevision: computeContentRevision(arrayWithSubshell),
    });
    expect(moved).toContain(")\nalias wk='work'\n# [Work]");

    // Escaped newline continuation inside `$(...)` must not treat argument `case` as a case opener
    const escapedNewlineCase = ["# [Shell]", 'x="$(printf "%s\\n" \\', 'case )"', "alias real='ok'"].join("\n");
    const parsed = toLogicalSections(escapedNewlineCase).flatMap((s) => parseAliases(s.content));
    expect(parsed.map((a) => a.name)).toEqual(["real"]);

    // Escaped newline immediately after `$(` must preserve command-start so `case` IS recognized
    const escapedNewlineAfterCmdSub = [
      "# [Git]",
      "alias gs='git status'",
      "x=$( \\",
      "  case $y in foo) echo ok ;; esac",
      "  # [Inner]",
      ")",
      "# [Work]",
      "alias wk='work'",
    ].join("\n");
    const movedEscaped = computeUpdatedContent(escapedNewlineAfterCmdSub, {
      config: aliasConfig,
      key: "wk",
      value: "work",
      targetSection: "Git",
      isEditing: true,
      existingKey: "wk",
      originalSection: "Work",
      lineNumber: 8,
      expectedRevision: computeContentRevision(escapedNewlineAfterCmdSub),
    });
    expect(movedEscaped).toContain(")\nalias wk='work'\n# [Work]");

    // Exact-line delete must refuse enclosing closing delimiters, process substitutions, backticks, unclosed `${...}`,
    // case/comment-open multiline openers, and attached heredocs
    for (const unsafeLine of [
      "export FOO=bar)",
      "export FOO=<(cat",
      "export FOO=`echo hi",
      'export FOO="${X:-"unclosed"',
      "export FOO=bar<<EOF",
      "export FOO=$(case $y in foo)",
      "export FOO=<(cat # )",
      "export FOO=(alpha # )",
    ]) {
      const doc = `# [Env]\n${unsafeLine}\n`;
      expect(() =>
        computeDeletedContent(doc, {
          config: exportConfig,
          existingKey: "FOO",
          sectionLabel: "Env",
          lineNumber: 2,
          expectedRevision: computeContentRevision(doc),
        }),
      ).toThrow(ScopedTargetError);
    }

    // Deleting a line immediately after a trailing `\`, `&&`, `||`, or `|` (at top level, inside `$(...)`, or after >1000-char line) must refuse
    const longPrefix = `echo ${"a".repeat(1010)} &&`;
    const longQuotedSubshellPrefix = `out="$(false && # ${"x".repeat(1000)}`;
    for (const continuedDoc of [
      "# [Env]\necho hello \\\nexport FOO=bar\nexport NEXT=keep\n",
      "# [Env]\ntest -f /tmp/x &&\nexport FOO=bar\nexport NEXT=keep\n",
      "# [Env]\nout=$(false &&\nexport FOO=bar\nprint ok)\n",
      `# [Env]\n${longPrefix}\nexport FOO=bar\nexport NEXT=keep\n`,
      `# [Env]\n${longQuotedSubshellPrefix}\nexport FOO=bar\nprint ok)"\n`,
    ]) {
      expect(() =>
        computeDeletedContent(continuedDoc, {
          config: exportConfig,
          existingKey: "FOO",
          sectionLabel: "Env",
          lineNumber: 3,
          expectedRevision: computeContentRevision(continuedDoc),
        }),
      ).toThrow(ScopedTargetError);
    }
  });
});
