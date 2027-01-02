/**
 * Secret masking tests for `DisambiguateTargetView` and `maskAllSecretsInLine`
 * across compound assignments, nested parameter/command/process substitutions,
 * arrays, append assignments, and deep nesting.
 */

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent, screen, waitFor } from "@testing-library/react";
import { useNavigation } from "@raycast/api";
import { maskAllSecretsInLine } from "../utils/secrets";
import { DisambiguateTargetView, formatCandidatePreview } from "../lib/disambiguate";

describe("disambiguation and shell secret masking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("masks secret exports (including compound lines and short commented secrets) and toggles reveal per row", async () => {
    const secretLine = 'export GITHUB_TOKEN="ghp_superSecretTokenValue999"';
    const secondSecretLine = 'export GITHUB_TOKEN="ghp_secondSecretToken111"';
    expect(formatCandidatePreview(secretLine, "GITHUB_TOKEN", "export", false)).not.toContain("superSecret");
    expect(formatCandidatePreview(secretLine, "GITHUB_TOKEN", "export", false)).toContain("•••••");
    expect(formatCandidatePreview(secretLine, "GITHUB_TOKEN", "export", true)).toBe(secretLine);

    // Compound line where non-secret DEBUG shares a line with API_TOKEN
    const compoundLine = 'export DEBUG=0 API_TOKEN="topSecretValue999"';
    expect(formatCandidatePreview(compoundLine, "DEBUG", "export", false)).not.toContain("topSecret");
    expect(formatCandidatePreview(compoundLine, "DEBUG", "export", false)).toContain("DEBUG=0");

    // Short secret followed by comment must be fully masked without leaking chars
    const shortCommented = "export API_KEY=ab12cd # production key comment";
    const maskedShort = formatCandidatePreview(shortCommented, "API_KEY", "export", false);
    expect(maskedShort).not.toContain("ab12cd");
    expect(maskedShort).toContain("••••••••");
    expect(maskedShort).toContain("# production key comment");

    // Embedded `#` at start of secret value and `$(...)` / backtick substitutions must stay fully masked
    const hashSecret = "export DEBUG=0 API_TOKEN=#abc123";
    const maskedHash = formatCandidatePreview(hashSecret, "DEBUG", "export", false);
    expect(maskedHash).not.toContain("abc123");
    expect(maskedHash).toContain("API_TOKEN=••••••••");

    const cmdSubSecret = "export API_KEY=$(printf %s abcdefghijklmnop)";
    const maskedCmdSub = formatCandidatePreview(cmdSubSecret, "API_KEY", "export", false);
    expect(maskedCmdSub).not.toContain("abcdefghij");
    expect(maskedCmdSub).toContain("•••••");

    const backtickSecret = "export API_KEY=`printf %s secretTokenValue99`";
    const maskedTick = formatCandidatePreview(backtickSecret, "API_KEY", "export", false);
    expect(maskedTick).not.toContain("secretToken");

    const onSelect = vi.fn().mockResolvedValue(undefined);
    const pop = vi.fn();
    vi.mocked(useNavigation).mockReturnValue({ pop, push: vi.fn() });

    render(
      <DisambiguateTargetView
        title="Choose Export to Delete: GITHUB_TOKEN"
        actionLabel="Delete This Export"
        destructive={true}
        reason="stale"
        itemName="GITHUB_TOKEN"
        itemType="export"
        candidates={[
          { lineNumber: 3, section: "Env", rawLine: secretLine },
          { lineNumber: 7, section: "Work", rawLine: secondSecretLine },
        ]}
        freshRevision="fresh-rev-123"
        onSelect={onSelect}
      />,
    );

    // Raw secrets must not appear anywhere on screen before reveal
    expect(screen.queryByText(/superSecret/)).toBeNull();
    expect(screen.queryByText(/secondSecret/)).toBeNull();

    // Clicking Reveal Value on the second candidate reveals ONLY the second secret
    const revealButtons = screen.getAllByText("Reveal Value");
    fireEvent.click(revealButtons[1]!);
    await waitFor(() => {
      expect(screen.getAllByText(/secondSecret/).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(/superSecret/)).toBeNull();

    // Clicking the second candidate's Delete action invokes onSelect with exact candidate and freshRevision
    const deleteButtons = screen.getAllByText("Delete This Export");
    fireEvent.click(deleteButtons[1]!);

    await waitFor(() => {
      expect(onSelect).toHaveBeenCalledWith(
        { lineNumber: 7, section: "Work", rawLine: secondSecretLine },
        "fresh-rev-123",
      );
      expect(pop).toHaveBeenCalled();
    });
  });

  it("masks nested double-quoted parameter expansion defaults in DisambiguateTargetView", () => {
    const secretLine = 'export API_KEY="${X:-"Bearer abcdefghijklmnop"}"';
    const masked = maskAllSecretsInLine(secretLine);
    expect(masked).not.toContain("Bearer");
    expect(masked).not.toContain("abcdefghijklmnop");

    // Single quotes inside double-quoted `${...}` stay literal and do not swallow trailing code
    const apostropheLine = 'export API_KEY="${X:-it\'s_super_secret}" # note';
    const maskedApostrophe = maskAllSecretsInLine(apostropheLine);
    expect(maskedApostrophe).not.toContain("super_secret");
    expect(maskedApostrophe).toContain("# note");

    const onSelect = vi.fn();
    const { unmount } = render(
      <DisambiguateTargetView
        title="Choose Export to Update: API_KEY"
        actionLabel="Update This Export"
        itemName="API_KEY"
        itemType="export"
        reason="ambiguous"
        candidates={[
          { lineNumber: 2, section: "Secrets", rawLine: secretLine },
          { lineNumber: 5, section: "Secrets", rawLine: apostropheLine },
        ]}
        freshRevision="rev-param"
        onSelect={onSelect}
      />,
    );

    expect(screen.queryByText(/Bearer/)).toBeNull();
    expect(screen.queryByText(/abcdefghijklmnop/)).toBeNull();
    expect(screen.queryByText(/super_secret/)).toBeNull();
    unmount();
  });

  it("masks case inside $(...), array assignments, append (+=), NBSP, process substitutions, and deep nesting in secrets", () => {
    const caseCmdSub = 'export API_KEY="$(case $x in foo) printf "Bearer exampletokenvalue";; esac)"';
    const maskedCase = maskAllSecretsInLine(caseCmdSub);
    expect(maskedCase).not.toContain("Bearer");
    expect(maskedCase).not.toContain("exampletokenvalue");

    const arraySecret = "export API_KEYS=(alpha bravo charlie)";
    const maskedArray = maskAllSecretsInLine(arraySecret);
    expect(maskedArray).not.toContain("alpha");
    expect(maskedArray).not.toContain("bravo");
    expect(maskedArray).not.toContain("charlie");

    const appendSecret = "export API_KEY+=appended_secret_value";
    const maskedAppend = maskAllSecretsInLine(appendSecret);
    expect(maskedAppend).toContain("API_KEY+=");
    expect(maskedAppend).not.toContain("appended_secret_value");

    const nbspSecret = "export API_KEY=part1\u00A0part2_secret";
    const maskedNbsp = maskAllSecretsInLine(nbspSecret);
    expect(maskedNbsp).not.toContain("part2_secret");

    const deep = `export API_KEY=${"$(".repeat(90)}secret${")".repeat(90)}`;
    expect(() => maskAllSecretsInLine(deep)).not.toThrow();
    expect(maskAllSecretsInLine(deep)).not.toContain("secret");

    // Deeply nested non-secret assignment must NEVER hide a trailing secret assignment
    const deepNonSecretPrefix = `DUMMY=${"${D:-".repeat(70)}ok${"}".repeat(70)} API_KEY=exampletokenvalue`;
    const maskedDeepTrailing = maskAllSecretsInLine(deepNonSecretPrefix);
    expect(maskedDeepTrailing).not.toContain("exampletokenvalue");

    // Empty `case x in esac` and zsh brace-form `case x { ... }` must close cleanly before trailing secrets
    const emptyCaseLine = "DEBUG=$(case x in esac) API_TOKEN=exampletokenvalue";
    expect(maskAllSecretsInLine(emptyCaseLine)).not.toContain("exampletokenvalue");

    const braceCaseLine = "DEBUG=$(case x { x) printf ok;; }) API_TOKEN=exampletokenvalue";
    expect(maskAllSecretsInLine(braceCaseLine)).not.toContain("exampletokenvalue");

    // Secret assignments inside a non-secret command substitution must still be masked
    const nestedCmdSubSecret = "RESULT=$( API_TOKEN=exampletokenvalue env)";
    expect(maskAllSecretsInLine(nestedCmdSubSecret)).not.toContain("exampletokenvalue");
    expect(maskAllSecretsInLine(nestedCmdSubSecret)).toContain("RESULT=$( API_TOKEN=");

    // Secret inside `$(...)` followed immediately by `)` must stop at `)` so trailing secrets still mask
    const trailingAfterCmdSubSecret = 'export R="$(API_TOKEN=demo)" API_KEY="Bearer secondexamplevalue"';
    const maskedTrailing = maskAllSecretsInLine(trailingAfterCmdSubSecret);
    expect(maskedTrailing).not.toContain("demo");
    expect(maskedTrailing).not.toContain("secondexamplevalue");

    // Process substitutions in secrets: both secret RHS `<(...)` and nested `API_TOKEN=...` inside `<(...)`
    const secretProcSub = "export API_KEY_FILE=<(print -r exampletokenvalue)";
    expect(maskAllSecretsInLine(secretProcSub)).not.toContain("exampletokenvalue");

    const nestedProcSub = "diff <(API_TOKEN=exampletokenvalue cmd1) <(cmd2)";
    expect(maskAllSecretsInLine(nestedProcSub)).not.toContain("exampletokenvalue");
    expect(maskAllSecretsInLine(nestedProcSub)).toContain("diff <(API_TOKEN=");
  });
});
