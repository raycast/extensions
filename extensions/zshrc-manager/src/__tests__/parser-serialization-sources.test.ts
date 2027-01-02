/**
 * Regression tests for parser, shell-safe serialization, guarded/dot sources,
 * section insertion, and partial-coverage reporting:
 * - Function visibility (`foo() { ... }` and `function bar { ... }`)
 * - Guarded & POSIX dot-style source lines (`. file`, `[ -f x ] && source x`, `if [ -f x ]; then source x; fi`)
 * - Shell-safe single-quote alias serialization & lossless round-trip
 * - Compound multi-assignment export refusal (`export FOO=1 BAR=2`)
 * - Section insertion strictly inside dashed/custom end markers + CRLF & trailing newline preservation
 * - Comment-aware array close-paren scanning (`git # )`)
 * - Reserved JS property section names (`constructor`, `toString`, `__proto__`) in `useZshrcFilter`
 * - `MAX_LINE_LENGTH` partial-coverage info notice in Health Check
 */

import { describe, it, expect } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseZshrc, toLogicalSections } from "../lib/parse-zshrc";
import { extractDetailed, extractEntries } from "../lib/pattern-registry";
import { analyzeSectionMarkers } from "../lib/section-detector";
import { findMatchingSection } from "../lib/section-writer";
import { parseAliases, parseFunctions, parsePlugins, parseSources } from "../utils/parsers";
import { calculateStatistics } from "../utils/statistics";
import { detectBrokenSources } from "../utils/validation";
import { createHealthIssues, useHealthReport } from "../hooks/useHealthReport";
import { useZshrcFilter } from "../hooks/useZshrcFilter";
import { aliasConfig } from "../edit-alias";
import { exportConfig } from "../edit-export";
import { computeDeletedContent, computeUpdatedContent, insertIntoSection } from "../lib/edit-item-write";
import { generateSourceWarning } from "../sources";
import { FILE_CONSTANTS } from "../constants";

describe("parser, serialization, section insertion, and source regressions", () => {
  describe("function visibility", () => {
    it("surfaces multiline foo() { ... } and keyword function bar { ... } across parseZshrc, sections, and stats", () => {
      const content = [
        "# [Helpers]",
        "mkcd() {",
        '  mkdir -p "$1" && cd "$1"',
        "}",
        "",
        "function greet {",
        '  echo "hello $1"',
        "}",
        "",
        "function cleanup() {",
        "  rm -rf ./tmp",
        "}",
      ].join("\n");

      const sections = toLogicalSections(content);
      expect(sections.map((s) => s.label)).toEqual(["Helpers"]);
      expect(sections[0]!.functionCount).toBe(3);

      const viaSections = sections.flatMap((s) => parseFunctions(s.content).map((f) => f.name));
      expect(viaSections).toEqual(["mkcd", "greet", "cleanup"]);

      const stats = calculateStatistics(sections);
      expect(stats.functions.map((f) => f.name)).toEqual(["mkcd", "greet", "cleanup"]);

      const entries = parseZshrc(content);
      const fnEntries = entries.filter((e) => e.type === "function");
      expect(fnEntries).toHaveLength(3);
      expect(fnEntries.every((e) => e.sectionLabel === "Helpers")).toBe(true);

      // Anonymous zsh function `function () { ... }` must NOT be listed as named "function"
      expect(parseFunctions("function () {\n  echo anon\n}")).toEqual([]);
    });

    it("does not let a preceding function or comment inside a function body hijack insertIntoSection or scoped edits", () => {
      const content = [
        "Tools() {",
        "  ## Inner",
        "  echo helper",
        "}",
        "",
        "# [Tools]",
        "helper() {",
        "  echo h",
        "}",
        "alias t='echo ok'",
      ].join("\n");
      const updated = insertIntoSection(content, "Tools", "alias t2='echo two'");
      expect(updated.indexOf("alias t2='echo two'")).toBeGreaterThan(updated.indexOf("# [Tools]"));
      expect(updated.indexOf("alias t2='echo two'")).toBeGreaterThan(updated.indexOf("alias t='echo ok'"));

      // `## Inner` inside function body (even after a literal `}` inside a multiline string,
      // a preceding heredoc containing an apostrophe, chained `<<A <<''` / `<<B!` heredocs,
      // or nested quotes inside `"$(...)"`) must NOT hijack section detection or insertion
      const fnWithQuotedBrace = [
        "# [Outer]",
        "cat <<'EOF'",
        "it's fine",
        "EOF",
        "Tools() {",
        "  cat <<A <<''",
        "  first body",
        "A",
        "  }",
        "",
        "  cat <<C <<B!",
        "  c body",
        "C",
        "  }",
        "B!",
        '  local s="$(tr -d "{" <<< x)"',
        '  local h="$(printf %s "<<EOF")"',
        '  local m="line1',
        '  }"',
        "  ## Inner",
        "  echo helper;# don't open quote",
        "  echo hi;# <<EOF",
        "}",
        "alias after_fn='echo ok'",
      ].join("\n");
      const innerInsertQuoted = insertIntoSection(fnWithQuotedBrace, "Inner", "export TOP=1");
      expect(innerInsertQuoted).toContain("# --- Inner --- #\nexport TOP=1");
      expect(innerInsertQuoted.indexOf("export TOP=1")).toBeGreaterThan(innerInsertQuoted.lastIndexOf("}"));
      // `"<<EOF"` inside `"$(...)"` must NOT start a heredoc or hide `after_fn`
      expect(parseAliases(fnWithQuotedBrace).map((a) => a.name)).toContain("after_fn");

      // Views, logical sections, and section-marker analysis must all ignore `## Inner` inside the function
      const parsedSections = toLogicalSections(fnWithQuotedBrace);
      expect(parsedSections.map((s) => s.label)).toEqual(["Outer"]);
      expect(parseZshrc(fnWithQuotedBrace).find((e) => e.originalLine.includes("after_fn"))?.sectionLabel).toBe(
        "Outer",
      );
      expect(
        analyzeSectionMarkers(fnWithQuotedBrace)
          .filter((m) => m.type !== "function_start" && m.type !== "function_end")
          .map((m) => m.name),
      ).toEqual(["Outer"]);
      expect(findMatchingSection(fnWithQuotedBrace, "Inner")).toBeNull();
      expect(findMatchingSection(fnWithQuotedBrace, "Outer")?.marker.name).toBe("Outer");

      // An unbalanced `{` inside `[[ ... ]]` in a function (with `## Inner`) must NOT hide later sections or hijack insertion
      const fnUnbalanced = [
        "# [A]",
        "check_brace() {",
        "  [[ $x == *{* ]] && echo yes",
        "  ## Inner",
        "}",
        "# [B]",
        "alias b='echo b'",
      ].join("\n");
      const insertedB = insertIntoSection(fnUnbalanced, "B", "alias b2='echo b2'");
      expect(insertedB.match(/# \[B\]|# --- B --- #/g)).toHaveLength(1);
      expect(insertedB).toContain("alias b='echo b'\nalias b2='echo b2'");
      const insertedA = insertIntoSection(fnUnbalanced, "A", "alias a2='echo a2'");
      expect(insertedA.indexOf("alias a2='echo a2'")).toBeGreaterThan(insertedA.indexOf("}"));
      expect(insertedA.indexOf("alias a2='echo a2'")).toBeLessThan(insertedA.indexOf("# [B]"));

      // Editing & deleting `t` inside `# [Tools]` after `helper() { ... }` must target `t`
      const deleted = computeDeletedContent(content, {
        config: aliasConfig,
        existingKey: "t",
        sectionLabel: "Tools",
        sectionOccurrence: 0,
      });
      expect(deleted).not.toContain("alias t=");
      expect(deleted).toContain("helper() {");
    });
  });

  describe("guarded and dot-style source lines", () => {
    it("parses POSIX dot sources, inline guarded sources, and block guarded sources", async () => {
      const tempHome = mkdtempSync(join(tmpdir(), "zshrc-sources-"));
      try {
        writeFileSync(join(tempHome, ".zpresent"), "# ok\n");

        const content = [
          "# [Sources]",
          ". ~/.zpresent",
          '. "$HOME/.zmissing_dot"',
          "[ -f ~/.zopt_single ] && source ~/.zopt_single",
          '[[ -r "$HOME/.zopt_double" ]] && . "$HOME/.zopt_double"',
          "test -e ~/.zopt_test && source ~/.zopt_test",
          'if [ -f "$HOME/.zopt_inline_if" ]; then source "$HOME/.zopt_inline_if"; fi',
          'if [[ -f "$HOME/.zopt_block" ]]; then',
          '  source "$HOME/.zopt_block"',
          "else",
          '  source "$HOME/.zelse_missing"',
          "fi",
          'if [ ! -f "$HOME/.znegated" ]; then',
          '  source "$HOME/.znegated"',
          "fi",
          'if [ -f "$HOME/.zpresent" ]; then',
          '  source "$HOME/.zmismatched_missing"',
          "fi",
          "./not-a-source-script.sh",
        ].join("\n");

        const parsed = parseSources(content);
        expect(parsed.map((s) => s.path)).toEqual([
          "~/.zpresent",
          '"$HOME/.zmissing_dot"',
          "~/.zopt_single",
          '"$HOME/.zopt_double"',
          "~/.zopt_test",
          '"$HOME/.zopt_inline_if"',
          '"$HOME/.zopt_block"',
          '"$HOME/.zelse_missing"',
          '"$HOME/.znegated"',
          '"$HOME/.zmismatched_missing"',
        ]);

        // Guarded flags must distinguish genuine guards from unguarded, else, negated, and mismatched guards
        const byPath = new Map(parsed.map((s) => [s.path, Boolean(s.guarded)]));
        expect(byPath.get("~/.zpresent")).toBe(false);
        expect(byPath.get('"$HOME/.zmissing_dot"')).toBe(false);
        expect(byPath.get("~/.zopt_single")).toBe(true);
        expect(byPath.get('"$HOME/.zopt_double"')).toBe(true);
        expect(byPath.get("~/.zopt_test")).toBe(true);
        expect(byPath.get('"$HOME/.zopt_inline_if"')).toBe(true);
        expect(byPath.get('"$HOME/.zopt_block"')).toBe(true);
        expect(byPath.get('"$HOME/.zelse_missing"')).toBe(false);
        expect(byPath.get('"$HOME/.znegated"')).toBe(false);
        expect(byPath.get('"$HOME/.zmismatched_missing"')).toBe(false);

        const broken = await detectBrokenSources(
          parsed.map((s) => ({ ...s, section: "Sources" })),
          tempHome,
        );
        expect(broken.brokenSources.map((b) => b.path)).toEqual([
          '"$HOME/.zmissing_dot"',
          '"$HOME/.zelse_missing"',
          '"$HOME/.znegated"',
          '"$HOME/.zmismatched_missing"',
        ]);

        // Sources view warning generator must agree with Health Check on guarded sources
        expect(
          generateSourceWarning({ path: "~/.zopt_single", section: "Sources", sectionStartLine: 1, guarded: true }),
        ).toBeNull();
      } finally {
        rmSync(tempHome, { recursive: true, force: true });
      }
    });

    it("handles guard disjunctions, commented guards, -d checks, chained && guards, --, extra args, # in path, and repeated backslashes in linear time", () => {
      const content = [
        "if [ -f /tmp/or_missing.zsh ] || true; then",
        "  source /tmp/or_missing.zsh",
        "fi",
        "if [ -f /tmp/posix_o.zsh -o -d /tmp ]; then",
        "  source /tmp/posix_o.zsh",
        "fi",
        "if [ -f /tmp/semi_true.zsh ]; true; then",
        "  source /tmp/semi_true.zsh",
        "fi",
        "if [ -f /tmp/multiline_true.zsh ]",
        "true",
        "then",
        "  source /tmp/multiline_true.zsh",
        "fi",
        "if [ -f /tmp/multiline_nested_if.zsh ]",
        "if true; then true; fi",
        "then",
        "  source /tmp/multiline_nested_if.zsh",
        "fi",
        "if [ -f /tmp/multiline_case.zsh ]",
        "case x in x) true ;; esac",
        "then",
        "  source /tmp/multiline_case.zsh",
        "fi",
        'if echo "[ -f /tmp/quoted_guard.zsh ]"; then',
        "  source /tmp/quoted_guard.zsh",
        "fi",
        "if true; then # [ -f /tmp/commented_guard.zsh ]",
        "  source /tmp/commented_guard.zsh",
        "fi",
        "if [ -d /tmp ]; then",
        "  source /tmp/dir_not_file.zsh",
        "fi",
        "if [ -f /tmp/a.zsh ] && [ -f /tmp/b.zsh ]; then",
        "  source /tmp/a.zsh",
        "  source /tmp/b.zsh",
        "fi",
        "[[ -f /tmp/compound_and.zsh && -r /tmp/compound_and.zsh ]] && source /tmp/compound_and.zsh",
        "[[ ! -f /tmp/compound_neg.zsh && -r /tmp/compound_neg.zsh ]] && source /tmp/compound_neg.zsh",
        "[[ -f /tmp/compound_or.zsh || -d /tmp ]] && source /tmp/compound_or.zsh",
        ". -- /tmp/dash_dash.zsh",
        "if [ -f /tmp/with_args.zsh ]; then source /tmp/with_args.zsh arg1 arg2; fi",
        "[ -f /tmp/enabled ] && source /tmp/extra#local.zsh",
        "[ -f /tmp/present.zsh ] # && source /tmp/commented_out.zsh",
        "test -f /tmp/present.zsh;# && source /tmp/semi_commented_out.zsh",
        'test -n "a && source /tmp/quoted_source.zsh"',
        "source /tmp/redirected.zsh>/dev/null",
      ].join("\n");

      const parsed = parseSources(content);
      const byPath = new Map(parsed.map((s) => [s.path, Boolean(s.guarded)]));
      expect(byPath.get("/tmp/or_missing.zsh")).toBe(false);
      expect(byPath.get("/tmp/posix_o.zsh")).toBe(false);
      expect(byPath.get("/tmp/semi_true.zsh")).toBe(false);
      expect(byPath.get("/tmp/multiline_true.zsh")).toBe(false);
      expect(byPath.get("/tmp/multiline_nested_if.zsh")).toBe(false);
      expect(byPath.get("/tmp/multiline_case.zsh")).toBe(false);
      expect(byPath.get("/tmp/quoted_guard.zsh")).toBe(false);
      expect(byPath.get("/tmp/commented_guard.zsh")).toBe(false);
      expect(byPath.get("/tmp/dir_not_file.zsh")).toBe(false);
      expect(byPath.get("/tmp/a.zsh")).toBe(true);
      expect(byPath.get("/tmp/b.zsh")).toBe(true);
      expect(byPath.get("/tmp/compound_and.zsh")).toBe(true);
      expect(byPath.get("/tmp/compound_neg.zsh")).toBe(false);
      expect(byPath.get("/tmp/compound_or.zsh")).toBe(false);
      expect(byPath.get("/tmp/dash_dash.zsh")).toBe(false);
      expect(byPath.get("/tmp/with_args.zsh")).toBe(true);
      expect(byPath.get("/tmp/extra#local.zsh")).toBe(false);
      expect(byPath.has("/tmp/commented_out.zsh")).toBe(false);
      expect(byPath.has("/tmp/semi_commented_out.zsh")).toBe(false);
      expect(byPath.has("/tmp/quoted_source.zsh")).toBe(false);
      expect(byPath.get("/tmp/redirected.zsh")).toBe(false);

      // An overlong `else` line skipped for ReDoS protection must clear active positive-branch guards
      const overlongElse = [
        "if [ -f /tmp/overlong_else.zsh ]; then",
        `else # ${"x".repeat(FILE_CONSTANTS.MAX_LINE_LENGTH + 50)}`,
        "  source /tmp/overlong_else.zsh",
        "fi",
      ].join("\n");
      expect(Boolean(parseSources(overlongElse)[0]?.guarded)).toBe(false);

      // Escaped `\;` before `#` is NOT a comment boundary, so inline `; fi` still closes the `if` frame
      const escapedSemiFi = [
        "if test -f /tmp/after_esc.zsh; then",
        "  echo hi\\;#; fi",
        "source /tmp/after_esc.zsh",
      ].join("\n");
      expect(Boolean(parseSources(escapedSemiFi)[0]?.guarded)).toBe(false);

      // ReDoS guard: repeated backslashes followed by unmatched tail completes promptly
      const adversarial = `if [ -f /tmp/x ]; then source /tmp/${"\\".repeat(80)}; echo ok; fi`;
      const start = performance.now();
      extractDetailed(adversarial);
      expect(performance.now() - start).toBeLessThan(100);
    });
  });

  describe("shell-safe alias quoting and compound export protection", () => {
    it("escapes single quotes safely and round-trips through parseAliases and edit-in-place", () => {
      const cmd = "echo 'two words'";
      const generated = aliasConfig.generateLine("say", cmd);
      expect(generated).toBe(`alias say='echo '"'"'two words'"'"''`);

      // Round-trips cleanly without double-escaping
      const parsed = parseAliases(generated);
      expect(parsed).toEqual([{ name: "say", command: cmd }]);

      // Also parses POSIX '\'' form produced by section-writer
      expect(parseAliases("alias say='echo '\\''two words'\\'''")).toEqual([{ name: "say", command: cmd }]);

      // Editing an existing single-quote-escaped alias updates it cleanly in place
      const file = `# [General]\n${generated}\n`;
      const updated = computeUpdatedContent(file, {
        config: aliasConfig,
        key: "say",
        value: "echo 'three words'",
        targetSection: "General",
        isEditing: true,
        existingKey: "say",
        originalSection: "General",
        sectionOccurrence: 0,
      });
      expect(parseAliases(updated)).toEqual([{ name: "say", command: "echo 'three words'" }]);

      // Multiline alias values are rejected rather than corrupting .zshrc
      expect(() => aliasConfig.generateLine("bad", "echo a\necho b")).toThrow(/line breaks/i);

      // Selecting an alias containing `#` in section A must fail closed instead of falling back to section B
      const crossSectionHash = ["# [Section A]", "alias x='echo #tag' # note", "# [Section B]", "alias x='other'"].join(
        "\n",
      );
      expect(() =>
        computeDeletedContent(crossSectionHash, {
          config: aliasConfig,
          existingKey: "x",
          sectionLabel: "Section A",
          sectionOccurrence: 0,
        }),
      ).toThrow(/cannot rewrite safely/i);

      // Double-quoted alias followed immediately by `#tag;;` (no whitespace) is NOT a comment and must not parse
      expect(parseAliases('alias x="hello"#tag;;')).toEqual([]);

      // Compound alias with whitespace after `=` (`alias x= 'y=echo hi'`) must NOT parse or delete `y`
      expect(parseAliases("alias x= 'y=echo hi'")).toEqual([]);

      // Double-quoted alias escapes decode POSIX double-quote escapes cleanly (`\"` -> `"`, preserve `\n`)
      const dqParsed = parseAliases('alias q="echo \\"hello\\"\\n" # note');
      expect(dqParsed).toEqual([{ name: "q", command: 'echo "hello"\\n' }]);
      expect(aliasConfig.generateLine("q", dqParsed[0]!.command)).toBe(`alias q='echo "hello"\\n'`);

      // Valid concatenated and nested-quote aliases remain visible in Aliases view (and fail closed on edit)
      expect(parseAliases("alias greet='echo '\"$USER\"")).toEqual([{ name: "greet", command: "echo $USER" }]);
      expect(parseAliases('alias gb="git checkout $(git branch | tr -d "* ")"')).toEqual([
        { name: "gb", command: 'git checkout $(git branch | tr -d "* ")' },
      ]);
      expect(() =>
        computeDeletedContent('# [Git]\nalias gb="git checkout $(git branch | tr -d "* ")"\n', {
          config: aliasConfig,
          existingKey: "gb",
          sectionLabel: "Git",
          sectionOccurrence: 0,
        }),
      ).toThrow(/cannot rewrite safely/i);
    });

    it("refuses compound exports while still allowing single-variable spaced substitutions", () => {
      const content = [
        "# [Env]",
        "export FOO=1 BAR=2",
        "export EMPTY= BAR=2",
        "export SEMI=1;BAR=2",
        "export AND=1&&BAR=2",
        "export PAREN_SPLIT=$(printf '(') B=$(printf ')')",
        "export ESC_PAREN_SPLIT=$(printf \\() B=$(printf \\))",
        'export QUOTED="hello world"',
        "export COMMENTED=vim # preferred",
        "export JAVA_HOME=$(/usr/libexec/java_home -v 17)",
        "export EDITOR=$(which nvim)",
        "export CALC=$((1 + 2))",
        "export FALLBACK=${X:-a b}",
        "export TICK=`which nvim`",
        'export NESTED="$(foo "a b")"',
      ].join("\n");

      for (const unsafeKey of ["FOO", "EMPTY", "SEMI", "AND", "PAREN_SPLIT", "ESC_PAREN_SPLIT"]) {
        expect(() =>
          computeDeletedContent(content, {
            config: exportConfig,
            existingKey: unsafeKey,
            sectionLabel: "Env",
            sectionOccurrence: 0,
          }),
        ).toThrow(/cannot rewrite safely/i);
      }

      // Commented simple export preserves inline comment on edit and deletes cleanly
      const editedCommented = computeUpdatedContent(content, {
        config: exportConfig,
        key: "COMMENTED",
        value: "nano",
        targetSection: "Env",
        isEditing: true,
        existingKey: "COMMENTED",
        originalSection: "Env",
        sectionOccurrence: 0,
      });
      expect(editedCommented).toContain("export COMMENTED=nano # preferred");
      expect(
        computeDeletedContent(content, {
          config: exportConfig,
          existingKey: "COMMENTED",
          sectionLabel: "Env",
          sectionOccurrence: 0,
        }),
      ).not.toContain("export COMMENTED=");

      // Single-variable spaced substitutions edit and delete cleanly
      for (const safeKey of ["QUOTED", "JAVA_HOME", "EDITOR", "CALC", "FALLBACK", "TICK", "NESTED"]) {
        const edited = computeUpdatedContent(content, {
          config: exportConfig,
          key: safeKey,
          value: '"updated"',
          targetSection: "Env",
          isEditing: true,
          existingKey: safeKey,
          originalSection: "Env",
          sectionOccurrence: 0,
        });
        expect(edited).toContain(`export ${safeKey}="updated"`);
        expect(edited).toContain("export FOO=1 BAR=2");

        const deleted = computeDeletedContent(content, {
          config: exportConfig,
          existingKey: safeKey,
          sectionLabel: "Env",
          sectionOccurrence: 0,
        });
        expect(deleted).not.toContain(`export ${safeKey}=`);
      }

      // ReDoS guard: long value run followed by failing suffix completes promptly
      const adversarial = `export HUGE=${"a".repeat(200)} BAD=2`;
      const start = performance.now();
      expect(exportConfig.generatePattern("HUGE").test(adversarial)).toBe(false);
      expect(performance.now() - start).toBeLessThan(100);
    });
  });

  describe("section end-marker insertion and EOL preservation", () => {
    it("inserts strictly before dashed and custom end markers instead of leaking into Unlabeled", () => {
      const dashed = ["# --- Git --- #", "alias gs='git status'", "", "# --- End Git --- #", ""].join("\n");

      const updatedDashed = insertIntoSection(dashed, "Git", "alias gl='git log'");
      const sections = toLogicalSections(updatedDashed);
      expect(sections.filter((s) => s.label === "Git")[0]!.aliasCount).toBe(2);
      expect(sections.some((s) => s.label === "Unlabeled" && s.aliasCount > 0)).toBe(false);
      expect(updatedDashed.indexOf("alias gl='git log'")).toBeLessThan(updatedDashed.indexOf("# --- End Git --- #"));
      expect(updatedDashed.endsWith("\n")).toBe(true);

      const tagged = ["# @start Dev", "alias d='docker'", "# @end Dev"].join("\n");
      const updatedTagged = insertIntoSection(tagged, "Dev", "alias dc='docker compose'");
      expect(updatedTagged.indexOf("alias dc='docker compose'")).toBeLessThan(updatedTagged.indexOf("# @end Dev"));
      expect(updatedTagged.endsWith("\n")).toBe(false);
    });

    it("preserves CRLF line endings and untouched blank lines when inserting or moving between sections", () => {
      const crlf = ["# [A]", "alias a='1'", "", "", "", "# [B]", "alias b='2'", ""].join("\r\n");

      const inserted = insertIntoSection(crlf, "A", "alias a2='12'");
      expect(inserted).toContain("\r\n");
      expect(inserted.replace(/\r\n/g, "")).not.toContain("\n");
      expect(inserted.endsWith("\r\n")).toBe(true);

      const moved = computeUpdatedContent(crlf, {
        config: aliasConfig,
        key: "a",
        value: "1",
        targetSection: "B",
        isEditing: true,
        existingKey: "a",
        originalSection: "A",
        sectionOccurrence: 0,
      });
      // Untouched triple blank lines and CRLF remain intact
      expect(moved).toContain("\r\n\r\n\r\n");
      expect(moved.replace(/\r\n/g, "")).not.toContain("\n");

      // Mixed CRLF/LF ending in LF must NOT slice off the last char OR rewrite the final LF to CRLF
      const mixed = "# old\r\nalias keep='ok'\n";
      const appended = insertIntoSection(mixed, "New", "alias added='1'");
      expect(appended).toContain("alias keep='ok'\n\n# --- New --- #\nalias added='1'\n");

      const mixedSection = "# [A]\r\nalias a='1'\r\n# [B]\nif true; then\n  echo ok\nfi\n";
      const insertedMixed = insertIntoSection(mixedSection, "A", "alias a2='2'");
      expect(insertedMixed).toContain("alias a='1'\r\nalias a2='2'\r\n");
      // Unrelated LF lines in section B must keep LF (not be converted to CRLF)
      expect(insertedMixed).toContain("# [B]\nif true; then\n  echo ok\nfi\n");

      // Edit, move, and delete in mixed-EOL files must also preserve every untouched LF line
      const editedMixed = computeUpdatedContent(mixedSection, {
        config: aliasConfig,
        key: "a",
        value: "11",
        targetSection: "A",
        isEditing: true,
        existingKey: "a",
        originalSection: "A",
        sectionOccurrence: 0,
      });
      expect(editedMixed).toContain("alias a='11'\r\n");
      expect(editedMixed).toContain("# [B]\nif true; then\n  echo ok\nfi\n");

      const movedMixed = computeUpdatedContent(mixedSection, {
        config: aliasConfig,
        key: "a",
        value: "1",
        targetSection: "B",
        isEditing: true,
        existingKey: "a",
        originalSection: "A",
        sectionOccurrence: 0,
      });
      expect(movedMixed).toContain("# [A]\r\n# [B]\nif true; then\n  echo ok\nfi\nalias a='1'\n");

      const deletedMixed = computeDeletedContent(mixedSection, {
        config: aliasConfig,
        existingKey: "a",
        sectionLabel: "A",
        sectionOccurrence: 0,
      });
      expect(deletedMixed).toBe("# [A]\r\n# [B]\nif true; then\n  echo ok\nfi\n");
    });
  });

  describe("array comment parens, reserved section names, and MAX_LINE_LENGTH notice", () => {
    it("ignores ) inside inline array comments so subsequent plugins are not dropped", () => {
      const content = ["plugins=(", "  git # )", "  docker", "  fzf # close ) here too", "  z", ")"].join("\n");

      expect(parsePlugins(content).map((p) => p.name)).toEqual(["git", "docker", "fzf", "z"]);
      expect(extractEntries(content).plugins.map((p) => p.name)).toEqual(["git", "docker", "fzf", "z"]);

      // Escaped whitespace before `#` (`git\ #theme`) is content, not a comment boundary
      const escapedSpaceHash = ["plugins=(git\\ #theme)", "alias after='ok'"].join("\n");
      expect(extractEntries(escapedSpaceHash).aliases.map((a) => a.name)).toEqual(["after"]);
    });

    it("groups sections named constructor, toString, and __proto__ without throwing", () => {
      const items = [
        { name: "a", section: "constructor" },
        { name: "b", section: "toString" },
        { name: "c", section: "__proto__" },
        { name: "d", section: "Unlabeled" },
      ];

      const { result } = renderHook(() => useZshrcFilter(items, ["name", "section"]));
      expect(Object.keys(result.current.grouped)).toEqual(["__proto__", "constructor", "toString", "Unlabeled"]);
      expect(result.current.grouped["constructor"]).toHaveLength(1);
      expect(result.current.grouped["toString"]).toHaveLength(1);
      expect(result.current.grouped["__proto__"]).toHaveLength(1);
    });

    it("records skipped >MAX_LINE_LENGTH lines and surfaces an info issue in Health Check", () => {
      const longLine = `alias huge='${"x".repeat(FILE_CONSTANTS.MAX_LINE_LENGTH + 50)}'`;
      const content = ["alias ok='1'", longLine, "alias ok2='2'"].join("\n");

      const detailed = extractDetailed(content);
      expect(detailed.skippedLongLines).toEqual([2]);
      expect(detailed.entries.aliases.map((a) => a.name)).toEqual(["ok", "ok2"]);

      const issues = createHealthIssues(
        { duplicates: [], totalDuplicates: 0 },
        { duplicates: [], totalDuplicates: 0 },
        { brokenSources: [], totalBroken: 0 },
        detailed.skippedLongLines,
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]!.severity).toBe("info");
      expect(issues[0]!.id).toBe("long-lines-skipped");
      expect(issues[0]!.description).toContain("line 2");

      // Merged Unlabeled chunks must preserve exact physical 1-based line numbers
      const withEmptyDashed = ["alias first='1'", "# --- Empty --- #", "# --- End Empty --- #", longLine].join("\n");
      const logical = toLogicalSections(withEmptyDashed);
      expect(logical[0]!.skippedLongLines).toEqual([4]);
    });

    it("wires guarded sources and skipped long lines end-to-end through useHealthReport", async () => {
      const longLine = `alias huge='${"x".repeat(FILE_CONSTANTS.MAX_LINE_LENGTH + 50)}'`;
      const content = [
        "# [General]",
        "[ -f ~/.definitely_missing_optional_zshrc ] && source ~/.definitely_missing_optional_zshrc",
        longLine,
      ].join("\n");
      const sections = toLogicalSections(content);

      const { result } = renderHook(() => useHealthReport(sections));
      await waitFor(() => expect(result.current.isChecking).toBe(false));

      expect(result.current.issues.some((i) => i.id.startsWith("broken-"))).toBe(false);
      const longIssue = result.current.issues.find((i) => i.id === "long-lines-skipped");
      expect(longIssue).toBeDefined();
      expect(longIssue?.severity).toBe("info");
      expect(longIssue?.description).toContain("line 3");
    });
  });
});
