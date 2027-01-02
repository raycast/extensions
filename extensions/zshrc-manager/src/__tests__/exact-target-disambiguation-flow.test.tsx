/**
 * Component and flow tests for stale edit/delete recovery through
 * `DisambiguateTargetView`, `EditItemForm`, and `deleteItem`.
 */

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent, screen, waitFor } from "@testing-library/react";
import { useNavigation } from "@raycast/api";
import { computeContentRevision } from "../lib/parse-zshrc";
import { ScopedTargetError } from "../lib/edit-item-write";
import { DisambiguateTargetView } from "../lib/disambiguate";
import { aliasConfig } from "../edit-alias";
import { deleteItem } from "../lib/delete-item";
import EditItemForm from "../lib/edit-item-form";

const mockReadRaw = vi.fn();
const mockWrite = vi.fn();
const mockReadPretty = vi.fn();
vi.mock("../lib/zsh", () => ({
  readZshrcFileRaw: (...args: unknown[]) => mockReadRaw(...args),
  writeZshrcFile: (...args: unknown[]) => mockWrite(...args),
  readZshrcFile: (...args: unknown[]) => mockReadPretty(...args),
  checkZshrcAccess: vi.fn().mockResolvedValue({ path: "/t/.zshrc", exists: true, readable: true, writable: true }),
  getZshrcPath: vi.fn(() => "/t/.zshrc"),
}));
vi.mock("../lib/cache", () => ({ clearCache: vi.fn() }));
vi.mock("../lib/history", () => ({ saveToHistory: vi.fn().mockResolvedValue(undefined) }));

let capturedOnSubmit: ((values: Record<string, string>) => Promise<void>) | undefined;
vi.mock("@raycast/utils", () => ({
  showFailureToast: vi.fn().mockResolvedValue(undefined),
  useCachedPromise: vi.fn(() => ({ data: undefined, isLoading: false, error: undefined, revalidate: vi.fn() })),
  useFrecencySorting: vi.fn((items: unknown[]) => ({ data: items, visitItem: vi.fn() })),
  useForm: vi.fn((options: { onSubmit: (values: Record<string, string>) => Promise<void> }) => {
    capturedOnSubmit = options.onSubmit;
    return {
      itemProps: {
        key: { id: "key", value: "" },
        value: { id: "value", value: "" },
        section: { id: "section", value: "Uncategorized" },
        newSectionName: { id: "newSectionName", value: "" },
      },
      handleSubmit: vi.fn(),
    };
  }),
}));

describe("stale revision disambiguation flows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedOnSubmit = undefined;
  });

  it("refreshes chooser candidates on a second stale edit and blocks synchronous double-select", async () => {
    let resolveFirst: (() => void) | undefined;
    const onRefresh = vi.fn();
    const onSelect = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve, reject) => {
            resolveFirst = () =>
              reject(
                new ScopedTargetError(
                  "stale",
                  "Changed again",
                  [{ lineNumber: 9, section: "Git", rawLine: "alias gs='latest'" }],
                  "rev-3",
                ),
              );
            void resolve;
          }),
      )
      .mockResolvedValueOnce(undefined);
    const pop = vi.fn();
    vi.mocked(useNavigation).mockReturnValue({ pop, push: vi.fn() });

    render(
      <DisambiguateTargetView
        title="Choose Alias to Update: gs"
        actionLabel="Update This Alias"
        reason="stale"
        itemName="gs"
        itemType="alias"
        candidates={[{ lineNumber: 4, section: "Git", rawLine: "alias gs='old'" }]}
        freshRevision="rev-2"
        onRefresh={onRefresh}
        onSelect={onSelect}
      />,
    );

    // Rapid double-click is blocked by the synchronous ref lock
    const btn = screen.getByText("Update This Alias");
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(onSelect).toHaveBeenCalledTimes(1);

    // Resolve first attempt as stale -> chooser updates in place to line 9 / rev-3
    resolveFirst!();
    await waitFor(() => {
      expect(screen.getAllByText("Line 9").length).toBeGreaterThan(0);
      expect(onRefresh).toHaveBeenCalled();
    });
    expect(pop).not.toHaveBeenCalled();

    // Retry succeeds with refreshed line 9 and rev-3
    fireEvent.click(screen.getByText("Update This Alias"));
    await waitFor(() => {
      expect(onSelect).toHaveBeenLastCalledWith(
        { lineNumber: 9, section: "Git", rawLine: "alias gs='latest'" },
        "rev-3",
      );
      expect(pop).toHaveBeenCalled();
    });
  });

  it("updates chosen candidate in place across renamed/different/unlabeled sections when the Section dropdown was not changed", async () => {
    const scenarios = [
      {
        originalSection: "Git",
        disk: ["# [Git]", "alias gs='old'", "# [Work]", "alias gs='work-gs'"].join("\n"),
        pickIndex: 1,
        assertUpdated: (disk: string) => {
          expect(disk).toContain("# [Git]\nalias gs='old'");
          expect(disk).toContain("# [Work]\nalias gs='updated'");
          expect(disk).not.toContain("# --- Git --- #");
        },
      },
      {
        originalSection: "Git",
        disk: ["# [VCS]", "alias gs='git status'"].join("\n"),
        pickIndex: 0,
        assertUpdated: (disk: string) => {
          expect(disk).toBe("# [VCS]\nalias gs='updated'");
          expect(disk).not.toContain("# --- Git --- #");
        },
      },
      {
        originalSection: "Unlabeled",
        disk: ["# [Git]", "alias gs='git status'"].join("\n"),
        pickIndex: 0,
        assertUpdated: (disk: string) => {
          expect(disk).toBe("# [Git]\nalias gs='updated'");
          expect(disk).not.toContain("# --- Unlabeled --- #");
        },
      },
    ];

    for (const scenario of scenarios) {
      vi.clearAllMocks();
      let diskContent = scenario.disk;
      mockReadPretty.mockImplementation(async () => diskContent);
      mockReadRaw.mockImplementation(async () => diskContent);
      mockWrite.mockImplementation(async (next: string) => {
        diskContent = next;
      });

      const push = vi.fn();
      const pop = vi.fn();
      vi.mocked(useNavigation).mockReturnValue({ pop, push });

      const { unmount: unmountForm } = render(
        <EditItemForm
          existingKey="gs"
          existingValue="git status"
          sectionLabel={scenario.originalSection}
          sectionOccurrence={0}
          lineNumber={2}
          fileRevision="stale-rev"
          config={aliasConfig}
        />,
      );

      await capturedOnSubmit!({
        key: "gs",
        value: "updated",
        section: scenario.originalSection,
        newSectionName: "",
      });
      expect(mockWrite).not.toHaveBeenCalled();
      expect(push).toHaveBeenCalledTimes(1);

      const pushedChooser = push.mock.calls[0]![0] as React.ReactElement;
      const { unmount: unmountChooser } = render(pushedChooser);
      const updateButtons = screen.getAllByText("Update This Alias");
      fireEvent.click(updateButtons[scenario.pickIndex]!);

      await waitFor(() => {
        expect(mockWrite).toHaveBeenCalledTimes(1);
      });
      scenario.assertUpdated(diskContent);
      unmountChooser();
      unmountForm();
    }
  });

  it("pushes DisambiguateTargetView from EditItemForm when save hits a stale revision, and applies the chosen line", async () => {
    const original = ["# [Git]", "alias gs='git status'", "alias gs='git stash'"].join("\n");
    const modifiedOnDisk = ["# banner", "# [Git]", "alias gs='git status'", "alias gs='git stash'"].join("\n");
    const staleRev = computeContentRevision(original);

    let diskContent = modifiedOnDisk;
    mockReadPretty.mockImplementation(async () => diskContent);
    mockReadRaw.mockImplementation(async () => diskContent);
    mockWrite.mockImplementation(async (next: string) => {
      diskContent = next;
    });

    const push = vi.fn();
    const pop = vi.fn();
    vi.mocked(useNavigation).mockReturnValue({ pop, push });
    const onSave = vi.fn();

    render(
      <EditItemForm
        existingKey="gs"
        existingValue="git stash"
        sectionLabel="Git"
        sectionOccurrence={0}
        lineNumber={3}
        fileRevision={staleRev}
        onSave={onSave}
        config={aliasConfig}
      />,
    );

    // Submit hits stale revision -> aborts write and pushes chooser
    await capturedOnSubmit!({ key: "gs", value: "git stash pop", section: "Git", newSectionName: "" });
    expect(mockWrite).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledTimes(1);

    // Render the pushed chooser and pick line 4 (`git stash`)
    const pushedChooser = push.mock.calls[0]![0] as React.ReactElement;
    const { unmount } = render(pushedChooser);
    const updateButtons = screen.getAllByText("Update This Alias");
    fireEvent.click(updateButtons[1]!);

    await waitFor(() => {
      expect(mockWrite).toHaveBeenCalledTimes(1);
      expect(diskContent).toContain("alias gs='git status'\nalias gs='git stash pop'");
      expect(onSave).toHaveBeenCalled();
    });
    unmount();
  });

  it("hands off stale deleteItem to onDisambiguate without writing, then deletes chosen line on re-entry", async () => {
    const original = ["# [Git]", "alias gs='git status'", "alias gs='git stash'"].join("\n");
    const modifiedOnDisk = ["# header", "# [Git]", "alias gs='git status'", "alias gs='git stash'"].join("\n");
    const staleRev = computeContentRevision(original);

    let diskContent = modifiedOnDisk;
    mockReadRaw.mockImplementation(async () => diskContent);
    mockWrite.mockImplementation(async (next: string) => {
      diskContent = next;
    });

    const onDisambiguate = vi.fn();
    const result = await deleteItem("gs", aliasConfig, true, "Git", 0, {
      lineNumber: 3,
      expectedRevision: staleRev,
      onDisambiguate,
    });

    expect(result).toBe(false);
    expect(mockWrite).not.toHaveBeenCalled();
    expect(onDisambiguate).toHaveBeenCalledTimes(1);

    const ctx = onDisambiguate.mock.calls[0]![0];
    expect(ctx.reason).toBe("stale");
    expect(ctx.candidates).toHaveLength(2);

    // Re-run targeting the chosen second candidate (line 4) with freshRevision
    const deleted = await deleteItem("gs", aliasConfig, true, ctx.candidates[1].section, 0, {
      lineNumber: ctx.candidates[1].lineNumber,
      expectedRevision: ctx.freshRevision,
    });
    expect(deleted).toBe(true);
    expect(diskContent).toContain("alias gs='git status'");
    expect(diskContent).not.toContain("git stash");
  });
});
