/**
 * End-to-end regression tests for Health Check false alarms and diagnostic accuracy.
 *
 * Uses the real parser (`toLogicalSections`), real `useHealthReport`, and real
 * filesystem fixtures (no mocked validators) to guarantee Health Check and
 * focused views agree on realistic multi-section zshrc configs.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { toLogicalSections } from "../lib/parse-zshrc";
import { useHealthReport } from "../hooks/useHealthReport";
import { expandUserPath } from "../lib/resolve";
import {
  areMutuallyExclusiveBranches,
  detectBrokenSources,
  detectDuplicateExports,
  isSelfReferentialExport,
} from "../utils/validation";
import { generateAliasWarning } from "../aliases";
import { generateExportWarning, type ExportItem } from "../exports";
import { extractEntries } from "../lib/pattern-registry";
import { aliasConfig } from "../edit-alias";
import { exportConfig } from "../edit-export";
import { computeDeletedContent, computeUpdatedContent } from "../lib/edit-item-write";

let tmpRoot: string;

beforeEach(() => {
  tmpRoot = mkdtempSync(join(tmpdir(), "health-false-alarms-"));
});

afterEach(() => {
  rmSync(tmpRoot, { recursive: true, force: true });
});

describe("Health Check false-alarm regressions", () => {
  describe("1. Quoted source paths", () => {
    it("does not report existing double-quoted or single-quoted source files as missing", async () => {
      const targetFile = join(tmpRoot, "my aliases.zsh");
      writeFileSync(targetFile, "alias hi='echo hi'\n");

      const sections = toLogicalSections(
        [
          "# [Sources]",
          `source "${targetFile}"`,
          `source '${targetFile}'`,
          `source "${targetFile}" # trailing comment`,
        ].join("\n"),
      );

      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.stats?.sources).toHaveLength(3);
      expect(result.current.errorIssues).toHaveLength(0);
      expect(result.current.issues).toHaveLength(0);
    });

    it("still reports missing quoted source files with unquoted expandedPath", async () => {
      const missingFile = join(tmpRoot, "missing.zsh");
      const res = await detectBrokenSources([{ path: `"${missingFile}"`, section: "Sources" }], tmpRoot);
      expect(res.totalBroken).toBe(1);
      expect(res.brokenSources[0]?.expandedPath).toBe(missingFile);
      expect(res.brokenSources[0]?.section).toBe("Sources");
    });

    it("respects zsh quoting rules for ~ and $HOME", () => {
      expect(expandUserPath("~/file.zsh", "/Users/me")).toBe("/Users/me/file.zsh");
      expect(expandUserPath('"$HOME/file.zsh"', "/Users/me")).toBe("/Users/me/file.zsh");
      expect(expandUserPath('"${HOME}/file.zsh"', "/Users/me")).toBe("/Users/me/file.zsh");
      // Double quotes suppress tilde expansion in zsh
      expect(expandUserPath('"~/file.zsh"', "/Users/me")).toBe("~/file.zsh");
      // Single quotes suppress $HOME expansion -> unresolved variable -> null (unknown)
      expect(expandUserPath("'$HOME/file.zsh'", "/Users/me")).toBeNull();
      expect(expandUserPath("'/opt/literal.zsh'", "/Users/me")).toBe("/opt/literal.zsh");
      // Mixed quoted/unquoted segments and backslash-escaped spaces
      expect(expandUserPath('"$HOME"/missing.zsh', "/Users/me")).toBe("/Users/me/missing.zsh");
      expect(expandUserPath("/opt/my\\ dir/file.zsh", "/Users/me")).toBe("/opt/my dir/file.zsh");
      // Trailing shell separator stops the operand, while quoted semicolons stay literal
      expect(expandUserPath('"$HOME/a.zsh"; echo hi', "/Users/me")).toBe("/Users/me/a.zsh");
      expect(expandUserPath('"/opt/a;b.zsh"', "/Users/me")).toBe("/opt/a;b.zsh");
      // $HOME followed by literal punctuation (hyphen) expands cleanly, while $HOME_EXTRA does not
      expect(expandUserPath('"$HOME-backup/init.zsh"', "/Users/me")).toBe("/Users/me-backup/init.zsh");
      expect(expandUserPath("$HOME-backup/init.zsh", "/Users/me")).toBe("/Users/me-backup/init.zsh");
      expect(expandUserPath('"$HOME_EXTRA/init.zsh"', "/Users/me")).toBeNull();
    });

    it("captures and resolves mixed-quoted and semicolon-terminated source operands end-to-end", async () => {
      const target = join(tmpRoot, "mixed.zsh");
      writeFileSync(target, "alias m='echo ok'\n");
      const semiTarget = join(tmpRoot, "after-semi.zsh");
      writeFileSync(semiTarget, "alias s='echo ok'\n");
      const missing = join(tmpRoot, "nope.zsh");

      const extracted = extractEntries(
        [`source "${tmpRoot}"/mixed.zsh`, `source "${semiTarget}"; echo loaded`, `source "${tmpRoot}"/nope.zsh`].join(
          "\n",
        ),
      );
      expect(extracted.sources).toHaveLength(3);
      expect(extracted.sources[0]?.path).toBe(`"${tmpRoot}"/mixed.zsh`);
      expect(extracted.sources[1]?.path).toBe(`"${semiTarget}"`);
      expect(extracted.sources[2]?.path).toBe(`"${tmpRoot}"/nope.zsh`);

      const broken = await detectBrokenSources(extracted.sources, tmpRoot);
      expect(broken.totalBroken).toBe(1);
      expect(broken.brokenSources[0]?.expandedPath).toBe(missing);
    });

    it("captures full command-substitution and process-substitution source operands without truncating", () => {
      const extracted = extractEntries(
        [
          "source $(brew --prefix)/share/zsh-autosuggestions/zsh-autosuggestions.zsh",
          "source <(kubectl completion zsh)",
        ].join("\n"),
      );
      expect(extracted.sources).toHaveLength(2);
      expect(extracted.sources[0]?.path).toBe("$(brew --prefix)/share/zsh-autosuggestions/zsh-autosuggestions.zsh");
      expect(extracted.sources[1]?.path).toBe("<(kubectl completion zsh)");
      // Both remain unexpandable without running a shell -> unknown (no false missing error)
      expect(expandUserPath(extracted.sources[0]!.path, "/Users/me")).toBeNull();
      expect(expandUserPath(extracted.sources[1]!.path, "/Users/me")).toBeNull();
    });

    it("preserves embedded spaces in already-unquoted PATH dirs when splitOnWhitespace is false", () => {
      expect(
        expandUserPath("/Applications/Visual Studio Code.app/Contents/Resources/app/bin", "/Users/me", {
          splitOnWhitespace: false,
        }),
      ).toBe("/Applications/Visual Studio Code.app/Contents/Resources/app/bin");
      expect(
        expandUserPath("$HOME/My Tools/bin # trailing comment", "/Users/me", {
          splitOnWhitespace: false,
        }),
      ).toBe("/Users/me/My Tools/bin");
    });
  });

  describe("2. Conditional if/else and case branches", () => {
    it("does not flag aliases defined in opposing if/elif/else branches", async () => {
      const sections = toLogicalSections(
        [
          "# [OS]",
          'if [[ "$OSTYPE" == darwin* ]]; then',
          "  alias ls='gls --color=auto'",
          'elif [[ "$OSTYPE" == linux* ]]; then',
          "  alias ls='ls --color=auto'",
          "else",
          "  alias ls='ls -G'",
          "fi",
        ].join("\n"),
      );

      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.stats?.aliases).toHaveLength(3);
      expect(result.current.warningIssues).toHaveLength(0);
    });

    it("still flags duplicate aliases inside the SAME conditional branch", async () => {
      const sections = toLogicalSections(
        [
          "# [OS]",
          'if [[ "$OSTYPE" == darwin* ]]; then',
          "  alias ls='gls'",
          "  alias ls='ls -G'",
          "else",
          "  alias ls='ls --color'",
          "fi",
        ].join("\n"),
      );

      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.warningIssues).toHaveLength(1);
      expect(result.current.warningIssues[0]?.title).toBe("Duplicate alias: ls");
      expect(result.current.warningIssues[0]?.description).toContain("Defined 2 times");
    });

    it("still flags duplicates across two independent if blocks", async () => {
      const sections = toLogicalSections(
        [
          "# [Checks]",
          "if [[ -n $TERM ]]; then",
          "  alias gs='git status'",
          "fi",
          "if [[ -d ~/.git ]]; then",
          "  alias gs='git status -sb'",
          "fi",
        ].join("\n"),
      );

      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.warningIssues).toHaveLength(1);
      expect(result.current.warningIssues[0]?.title).toBe("Duplicate alias: gs");
    });

    it("does not flag aliases in different case arms and fails closed on ambiguous deletes", async () => {
      const caseContent = [
        "# [Case]",
        'case "$OSTYPE" in',
        "  darwin*)",
        "    alias open_cmd='open'",
        "    ;;",
        "  linux*)",
        "    alias open_cmd='xdg-open'",
        "    ;;",
        "esac",
      ].join("\n");

      const extracted = extractEntries(caseContent);
      expect(extracted.aliases).toHaveLength(2);
      expect(extracted.aliases[0]?.conditionalBranch).toBe("case-1:0");
      expect(extracted.aliases[1]?.conditionalBranch).toBe("case-1:1");

      const sections = toLogicalSections(caseContent);
      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.stats?.aliases).toHaveLength(2);
      expect(result.current.warningIssues).toHaveLength(0);

      // Write path refuses to guess between the two arms in the same section
      expect(() =>
        computeDeletedContent(caseContent, {
          config: aliasConfig,
          existingKey: "open_cmd",
          sectionLabel: "Case",
          sectionOccurrence: 0,
        }),
      ).toThrow(/Multiple definitions/);
    });

    it("handles inline ;; terminators on exports without corrupting case syntax on edit/delete", async () => {
      const caseContent = [
        "# [Case]",
        'case "$OSTYPE" in',
        "  darwin*)",
        "    export EDITOR=vim",
        "    export EDITOR=emacs ;;",
        "  linux*)",
        "    export EDITOR=nano ;;",
        "esac",
      ].join("\n");

      const extracted = extractEntries(caseContent);
      expect(extracted.exports).toHaveLength(3);
      expect(extracted.exports[0]?.conditionalBranch).toBe("case-1:0");
      expect(extracted.exports[1]?.conditionalBranch).toBe("case-1:0");
      expect(extracted.exports[2]?.conditionalBranch).toBe("case-1:1");

      const sections = toLogicalSections(caseContent);
      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.warningIssues).toHaveLength(1);
      expect(result.current.warningIssues[0]?.description).toContain("Defined 2 times");

      // Single-arm inline `;;` export refuses rewrite instead of stripping `;;`
      const singleInlineCase = ["# [Case]", 'case "$OSTYPE" in', "  darwin*)", "    export EDITOR=vim ;;", "esac"].join(
        "\n",
      );
      expect(() =>
        computeUpdatedContent(singleInlineCase, {
          config: exportConfig,
          key: "EDITOR",
          value: "nano",
          targetSection: "Case",
          isEditing: true,
          existingKey: "EDITOR",
          originalSection: "Case",
          sectionOccurrence: 0,
        }),
      ).toThrow(/cannot rewrite safely/);
      expect(() =>
        computeDeletedContent(singleInlineCase, {
          config: exportConfig,
          existingKey: "EDITOR",
          sectionLabel: "Case",
          sectionOccurrence: 0,
        }),
      ).toThrow(/cannot rewrite safely/);

      // Single-line `;; esac`, `; esac`, `; fi`, `;&`, `;|` all refuse rewrite,
      // while quoted `;;` inside a value remains editable
      const inlineEsacCase = [
        "# [Case]",
        'case "$OSTYPE" in',
        "  darwin*)",
        "    export EDITOR=vim ;; esac",
        "export EDITOR=nano",
      ].join("\n");
      const inlineEsacExtracted = extractEntries(inlineEsacCase);
      expect(inlineEsacExtracted.exports).toHaveLength(2);
      expect(inlineEsacExtracted.exports[0]?.conditionalBranch).toBe("case-1:0");
      expect(inlineEsacExtracted.exports[1]?.conditionalBranch).toBeUndefined();
      const inlineEsacConflicts = detectDuplicateExports(
        inlineEsacExtracted.exports.map((exp) => ({
          variable: exp.variable,
          value: exp.value,
          section: "Case",
          conditionalBranch: exp.conditionalBranch,
        })),
      );
      expect(inlineEsacConflicts.totalDuplicates).toBe(1);
      expect(inlineEsacConflicts.duplicates[0]?.name).toBe("EDITOR");

      for (const unsafeLine of [
        "    export EDITOR=vim ;; esac",
        "    export EDITOR=vim; esac",
        "    export EDITOR=vim; fi",
        "    export EDITOR=vim ;&",
        "    export EDITOR=vim ;|",
      ]) {
        const snippet = ["# [Case]", unsafeLine].join("\n");
        expect(() =>
          computeUpdatedContent(snippet, {
            config: exportConfig,
            key: "EDITOR",
            value: "nano",
            targetSection: "Case",
            isEditing: true,
            existingKey: "EDITOR",
            originalSection: "Case",
            sectionOccurrence: 0,
          }),
        ).toThrow(/cannot rewrite safely/);
      }

      // Quoted `;;`, unquoted escapes (`it\'s`), and ANSI-C `$'...'` remain editable,
      // while escaped whitespace before `#` (e.g. `export LABEL=Ticket\ #42; fi`) is refused
      for (const [snippet, key, expected] of [
        ['# [Env]\nexport MESSAGE="first;;second"', "MESSAGE", '# [Env]\nexport MESSAGE="updated"'],
        ["# [Env]\nexport GREETING=it\\'s", "GREETING", '# [Env]\nexport GREETING="updated"'],
        ["# [Env]\nexport P=$'it\\'s'", "P", '# [Env]\nexport P="updated"'],
      ] as const) {
        expect(
          computeUpdatedContent(snippet, {
            config: exportConfig,
            key,
            value: '"updated"',
            targetSection: "Env",
            isEditing: true,
            existingKey: key,
            originalSection: "Env",
            sectionOccurrence: 0,
          }),
        ).toBe(expected);
      }

      expect(() =>
        computeUpdatedContent("# [Env]\nexport LABEL=Ticket\\ #42; fi", {
          config: exportConfig,
          key: "LABEL",
          value: "updated",
          targetSection: "Env",
          isEditing: true,
          existingKey: "LABEL",
          originalSection: "Env",
          sectionOccurrence: 0,
        }),
      ).toThrow(/cannot rewrite safely/);

      // Chained commands and sibling assignments on an export line must fail closed
      // so deleting or editing the export never deletes unrelated commands.
      for (const compound of [
        '# [Env]\nexport PROMPT_MARK="\\#"; source ~/.local.zsh',
        "# [Env]\nexport FOO=1 BAR=2",
        "# [Env]\nexport FOO=1 && echo done",
        "# [Env]\nexport FOO=${X:-\\{} BAR=\\}",
        "# [Env]\nexport FOO=${X:-\\{}; print -r -- \\}",
        "# [Env]\nexport FOO=${X:-'{'} BAR=}",
        "# [Env]\nexport FOO=${X:-'{'}; print -r -- foo}bar",
        "# [Env]\nexport FOO=ok>/dev/null",
      ]) {
        const key = compound.includes("PROMPT_MARK") ? "PROMPT_MARK" : "FOO";
        expect(() =>
          computeDeletedContent(compound, {
            config: exportConfig,
            existingKey: key,
            sectionLabel: "Env",
            sectionOccurrence: 0,
          }),
        ).toThrow(/cannot rewrite safely/);
      }
      // Standalone escaped `\#` inside quotes and nested `${X:-${Y:-fallback}}` still edit cleanly
      expect(
        computeUpdatedContent('# [Env]\nexport PROMPT_MARK="\\#"', {
          config: exportConfig,
          key: "PROMPT_MARK",
          value: '"$"',
          targetSection: "Env",
          isEditing: true,
          existingKey: "PROMPT_MARK",
          originalSection: "Env",
          sectionOccurrence: 0,
        }),
      ).toBe('# [Env]\nexport PROMPT_MARK="$"');
      expect(
        computeUpdatedContent("# [Env]\nexport FALLBACK=${X:-${Y:-fallback}}", {
          config: exportConfig,
          key: "FALLBACK",
          value: '"updated"',
          targetSection: "Env",
          isEditing: true,
          existingKey: "FALLBACK",
          originalSection: "Env",
          sectionOccurrence: 0,
        }),
      ).toBe('# [Env]\nexport FALLBACK="updated"');

      // A commented `;;` export still counts as a visible definition so the
      // write path refuses as ambiguous rather than deleting the other arm
      const commentedCase = [
        "# [Case]",
        'case "$OSTYPE" in',
        "  darwin*)",
        "    export EDITOR=vim ;; # mac",
        "  linux*)",
        "    export EDITOR=nano",
        "    ;;",
        "esac",
      ].join("\n");
      expect(() =>
        computeDeletedContent(commentedCase, {
          config: exportConfig,
          existingKey: "EDITOR",
          sectionLabel: "Case",
          sectionOccurrence: 0,
        }),
      ).toThrow(/Multiple definitions/);
    });

    it("does not surface inline ;; aliases that the line-level write matcher cannot identify", () => {
      const mixedCase = [
        "# [Case]",
        'case "$OSTYPE" in',
        "  darwin*)",
        "    alias open_cmd='open' ;;",
        "  linux*)",
        "    alias open_cmd='xdg-open'",
        "    ;;",
        "esac",
      ].join("\n");

      // Display parser and line-level write matcher agree on which alias exists
      const extracted = extractEntries(mixedCase);
      expect(extracted.aliases).toHaveLength(1);
      expect(extracted.aliases[0]?.command).toBe("xdg-open");
      expect(aliasConfig.matchesDisplayLine("    alias open_cmd='open' ;;", "open_cmd")).toBe(false);
      expect(aliasConfig.matchesDisplayLine("    alias open_cmd='xdg-open'", "open_cmd")).toBe(true);
    });

    it("ignores quoted fi/esac/;; tokens inside alias commands when tracking branches", async () => {
      const sections = toLogicalSections(
        [
          "# [OS]",
          'if [[ "$OSTYPE" == darwin* ]]; then',
          '  alias check="if test -f foo; then echo yes; fi; echo done"',
          "  alias ls='gls'",
          "else",
          "  alias ls='ls --color'",
          "fi",
        ].join("\n"),
      );

      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.stats?.aliases).toHaveLength(3);
      expect(result.current.warningIssues).toHaveLength(0);
    });

    it("preserves multiline quote state and if-condition phase so real duplicates are not suppressed", async () => {
      const multilineQuoteConfig = [
        "# [Env]",
        "banner='",
        "if true; then",
        "'",
        "export MODE=one",
        "banner='",
        "else",
        "'",
        "export MODE=two",
      ].join("\n");
      const multilineSections = toLogicalSections(multilineQuoteConfig);
      const { result: multilineResult } = renderHook(() => useHealthReport(multilineSections));
      await waitFor(() => expect(multilineResult.current.isChecking).toBe(false));
      expect(multilineResult.current.warningIssues).toHaveLength(1);
      expect(multilineResult.current.warningIssues[0]?.title).toBe("Duplicate export: MODE");

      const conditionPhaseConfig = [
        "# [Cond]",
        "if true",
        "  export MODE=before",
        "  false",
        "then",
        "  :",
        "else",
        "  export MODE=after",
        "fi",
      ].join("\n");
      const condSections = toLogicalSections(conditionPhaseConfig);
      const { result: condResult } = renderHook(() => useHealthReport(condSections));
      await waitFor(() => expect(condResult.current.isChecking).toBe(false));
      expect(condResult.current.warningIssues).toHaveLength(1);
      expect(condResult.current.warningIssues[0]?.title).toBe("Duplicate export: MODE");

      // Zsh brace-style `if [[ a ]] {` (multi-line and one-line) does not leave an unclosed frame
      const braceIfConfig = [
        "# [Brace]",
        "if [[ -n $TERM ]] {",
        "  alias brace_a='one'",
        "}",
        "if [[ -n $TERM ]] { echo ok }",
        "alias brace_a='two'",
      ].join("\n");
      const braceExtracted = extractEntries(braceIfConfig);
      expect(braceExtracted.aliases[0]?.conditionalBranch).toBeUndefined();
      expect(braceExtracted.aliases[1]?.conditionalBranch).toBeUndefined();

      // Here-document bodies never alter conditional or quote state, while
      // `<<<` here-strings and `(( 1 << 3 ))` bit-shifts never start a heredoc
      const heredocConfig = [
        "# [Heredoc]",
        'read x <<< "$foo"',
        "(( mask = (1 + (2)) << 3 ))",
        "((",
        "  shifted = (1 + (2)) << 3",
        "))",
        "cat <<'EOF'",
        "if true; then",
        "don't break quotes",
        "EOF",
        "alias hd='one'",
        "cat <<'EOF'",
        "else",
        "EOF",
        "alias hd='two'",
        "cat <<EOF+",
        "alias ignored_in_plus='skip'",
        "EOF+",
        "alias after_plus='kept'",
        "cat <<A <<B!",
        "alias ignored_in_a='skip'",
        "A",
        "alias ignored_in_b='skip'",
        "B!",
        "alias after_chained='kept'",
        "cat <<''",
        "alias ignored_in_empty='skip'",
        "",
        "alias after_empty='kept'",
      ].join("\n");
      const heredocExtracted = extractEntries(heredocConfig);
      expect(heredocExtracted.aliases.map((a) => a.name)).toEqual([
        "hd",
        "hd",
        "after_plus",
        "after_chained",
        "after_empty",
      ]);
      expect(heredocExtracted.aliases[0]?.conditionalBranch).toBeUndefined();
      expect(heredocExtracted.aliases[1]?.conditionalBranch).toBeUndefined();

      // Case `;|` fallthrough stops inferring exclusion for later arms
      const fallthroughCase = [
        "# [Case]",
        "case a in",
        "  a)",
        "    alias ft='one'",
        "    ;|",
        "  b)",
        "    :",
        "    ;;",
        "  a)",
        "    alias ft='two'",
        "    ;;",
        "esac",
      ].join("\n");
      const ftSections = toLogicalSections(fallthroughCase);
      const { result: ftResult } = renderHook(() => useHealthReport(ftSections));
      await waitFor(() => expect(ftResult.current.isChecking).toBe(false));
      expect(ftResult.current.stats?.aliases).toHaveLength(2);
      expect(ftResult.current.warningIssues).toHaveLength(1);

      // Mid-line complete `if ...; fi ;;` does not close outer `if` or skip `;;`,
      // ANSI-C `$'it\'s'` does not desync quotes, and leading `;; linux*)` advances arms
      const complexCase = [
        "# [Complex]",
        "X=$'it\\'s'",
        'case "$OSTYPE" in',
        "  darwin*)",
        "    alias cm='mac'",
        "    if [[ -n $X ]]; then echo ok; fi ;;",
        "  freebsd*)",
        "    alias cm='bsd'",
        "  ;; linux*)",
        "    alias cm='linux'",
        "    ;;",
        "esac",
      ].join("\n");
      const complexExtracted = extractEntries(complexCase);
      expect(complexExtracted.aliases).toHaveLength(3);
      expect(complexExtracted.aliases[0]?.conditionalBranch).toBe("case-1:0");
      expect(complexExtracted.aliases[1]?.conditionalBranch).toBe("case-1:1");
      expect(complexExtracted.aliases[2]?.conditionalBranch).toBe("case-1:2");
    });

    it("preserves opposing if/else branch identity across section headers", async () => {
      const sections = toLogicalSections(
        [
          'if [[ "$OSTYPE" == darwin* ]]; then',
          "# [Mac]",
          "alias ls='gls'",
          "else",
          "# [Other]",
          "alias ls='ls --color'",
          "fi",
        ].join("\n"),
      );

      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.stats?.aliases).toHaveLength(2);
      expect(result.current.warningIssues).toHaveLength(0);
    });

    it("does not flag opposing aliases when a multiline if/elif condition ends with inline `; then`", async () => {
      const sections = toLogicalSections(
        [
          'if [[ -n "$ZSH_VERSION" ]] &&',
          '   [[ -f "$HOME/.zshrc.local" ]]; then',
          "  alias ll='ls -l'",
          'elif [[ -n "$BASH_VERSION" ]] &&',
          '     [[ -f "$HOME/.bashrc" ]]; then',
          "  alias ll='ls -la'",
          "else",
          "  alias ll='ls -a'",
          "fi",
        ].join("\n"),
      );

      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.stats?.aliases).toHaveLength(3);
      expect(result.current.warningIssues).toHaveLength(0);
    });

    it("matches focused Aliases warning generator with branch mutual exclusion", () => {
      const a = { name: "ls", command: "gls", section: "OS", sectionStartLine: 1, conditionalBranch: "s0:if-1:0" };
      const b = { name: "ls", command: "ls", section: "OS", sectionStartLine: 1, conditionalBranch: "s0:if-1:1" };
      expect(areMutuallyExclusiveBranches(a.conditionalBranch, b.conditionalBranch)).toBe(true);
      expect(generateAliasWarning(a, [a, b])?.type).not.toBe("duplicate");
    });
  });

  describe("3. Self-referential exports (PATH, FPATH, MANPATH)", () => {
    it("does not flag repeated self-referential export PATH lines", async () => {
      const sections = toLogicalSections(
        [
          "# [Homebrew]",
          'export PATH="/opt/homebrew/bin:$PATH"',
          "# [Local]",
          'export PATH="$HOME/.local/bin:${PATH}"',
          'export FPATH="$HOME/.zfunc:$FPATH"',
          'export FPATH="/opt/homebrew/share/zsh/site-functions:$FPATH"',
        ].join("\n"),
      );

      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.stats?.exports).toHaveLength(4);
      expect(result.current.warningIssues).toHaveLength(0);
    });

    it("STILL warns when a later export PATH drops $PATH and overwrites earlier PATH", async () => {
      const sections = toLogicalSections(
        [
          "# [Homebrew]",
          'export PATH="/opt/homebrew/bin:$PATH"',
          "# [Oops]",
          'export PATH="/usr/local/custom/bin"',
        ].join("\n"),
      );

      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.warningIssues).toHaveLength(1);
      expect(result.current.warningIssues[0]?.title).toBe("Duplicate export: PATH");
      expect(result.current.warningIssues[0]?.description).toContain("Defined 2 times");
    });

    it("handles single-quoted, escaped, and commented $PATH correctly and flags only conflicting rows in Exports", () => {
      expect(isSelfReferentialExport("PATH", '"$HOME/bin:$PATH"')).toBe(true);
      expect(isSelfReferentialExport("PATH", '"${PATH}:/opt/bin"')).toBe(true);
      expect(isSelfReferentialExport("PATH", "'$PATH:/literal'")).toBe(false);
      expect(isSelfReferentialExport("PATH", "'/literal' # $PATH")).toBe(false);
      expect(isSelfReferentialExport("PATH", '"/reset" # drops $PATH')).toBe(false);
      expect(isSelfReferentialExport("PATH", '"\\$PATH:/literal"')).toBe(false);
      expect(isSelfReferentialExport("PATH", '"$PATH_EXTRA:/foo"')).toBe(false);
      // ANSI-C `$'...'` quoting never expands variables even after `\'`
      expect(isSelfReferentialExport("FOO", "$'don\\'t $FOO'")).toBe(false);
      // `${FOO:+new}` / `${FOO+new}` replace the previous value instead of retaining it
      expect(isSelfReferentialExport("FOO", '"${FOO:+new}"')).toBe(false);
      expect(isSelfReferentialExport("FOO", '"${FOO+new}"')).toBe(false);
      // `${FOO:-default}` retains the previous value when set
      expect(isSelfReferentialExport("FOO", '"${FOO:-default}"')).toBe(true);
      // Command separator and sibling assignment boundaries stop self-ref scanning,
      // while spaces/semicolons inside quotes, `$(...)`, backticks, or escapes stay in value
      expect(isSelfReferentialExport("EDITOR", 'nvim; export VISUAL="$EDITOR"')).toBe(false);
      expect(isSelfReferentialExport("EDITOR", 'nvim VISUAL="$EDITOR"')).toBe(false);
      expect(isSelfReferentialExport("EDITOR", ' VISUAL="$EDITOR"')).toBe(false);
      expect(isSelfReferentialExport("PATH", "$(printf '(') OTHER=\"$PATH\"")).toBe(false);
      expect(isSelfReferentialExport("PATH", '"$(cmd; echo $PATH)"')).toBe(true);
      expect(isSelfReferentialExport("PATH", "$(brew --prefix)/bin:$PATH")).toBe(true);
      expect(isSelfReferentialExport("PATH", "`echo /opt/bin`:$PATH")).toBe(true);
      expect(isSelfReferentialExport("PATH", "/my\\ dir:$PATH")).toBe(true);

      const multiAssignOverwrite = detectDuplicateExports([
        { variable: "EDITOR", value: "vim", section: "A" },
        { variable: "EDITOR", value: 'nvim VISUAL="$EDITOR"', section: "B" },
      ]);
      expect(multiAssignOverwrite.duplicates).toEqual([{ name: "EDITOR", count: 2, sections: ["A", "B"] }]);

      const res = detectDuplicateExports([
        { variable: "EDITOR", value: "vim", section: "A" },
        { variable: "EDITOR", value: "code", section: "B" },
      ]);
      expect(res.duplicates).toEqual([{ name: "EDITOR", count: 2, sections: ["A", "B"] }]);

      // In focused Exports view, only entries participating in an actual overwrite
      // conflict should warn — NOT an opposing-branch or additive entry.
      const macFirst: ExportItem = {
        variable: "PATH",
        value: '"/opt/homebrew/bin:$PATH"',
        section: "Mac",
        sectionStartLine: 1,
        conditionalBranch: "if-1:0",
      };
      const macWipe: ExportItem = {
        variable: "PATH",
        value: '"/only/this"',
        section: "Mac",
        sectionStartLine: 1,
        conditionalBranch: "if-1:0",
      };
      const linuxOther: ExportItem = {
        variable: "PATH",
        value: '"/usr/local/bin:$PATH"',
        section: "Linux",
        sectionStartLine: 10,
        conditionalBranch: "if-1:1",
      };
      const all = [macFirst, macWipe, linuxOther];
      expect(generateExportWarning(macFirst, all)?.type).toBe("duplicate");
      expect(generateExportWarning(macWipe, all)?.type).toBe("duplicate");
      expect(generateExportWarning(linuxOther, all)).toBeNull();
    });
  });

  describe("4. Exact cross-section counts (no quadratic multiplication, comment hits, or substring matches)", () => {
    it("counts one alias in each of two sections as 2, not 4", async () => {
      const sections = toLogicalSections(
        ["# [Git]", "alias gs='git status'", "# [Personal]", "alias gs='git status -sb'"].join("\n"),
      );

      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.warningIssues).toHaveLength(1);
      expect(result.current.warningIssues[0]?.title).toBe("Duplicate alias: gs");
      expect(result.current.warningIssues[0]?.description).toBe("Defined 2 times in: Git, Personal");
    });

    it("does not count a commented-out alias in another section as a duplicate", async () => {
      const sections = toLogicalSections(
        ["# [Git]", "alias gs='git status'", "# [Old]", "# alias gs='git status -s'"].join("\n"),
      );

      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.stats?.aliases).toHaveLength(1);
      expect(result.current.warningIssues).toHaveLength(0);
    });

    it("does not confuse MANPATH= with PATH= across sections", async () => {
      const sections = toLogicalSections(
        ["# [Paths]", 'export PATH="/opt/homebrew/bin:$PATH"', "# [Docs]", 'export MANPATH="/usr/share/man"'].join(
          "\n",
        ),
      );

      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.stats?.exports).toHaveLength(2);
      expect(result.current.warningIssues).toHaveLength(0);
    });
  });
});
