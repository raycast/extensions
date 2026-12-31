import { beforeEach, describe, expect, it, vi } from "vitest";

const { runWingetUpgradeBatchElevatedMock, enrichFailureMessageMock } = vi.hoisted(() => ({
  runWingetUpgradeBatchElevatedMock: vi.fn(),
  enrichFailureMessageMock: vi.fn(async (result) => result),
}));

vi.mock("./spawn", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./spawn")>();
  return {
    ...actual,
    runWingetUpgradeBatchElevated: runWingetUpgradeBatchElevatedMock,
  };
});

vi.mock("./recovery", () => ({
  enrichFailureMessage: enrichFailureMessageMock,
}));

import { upgradePackagesElevatedBatch } from "./commands";
import type { BatchUpgradeTarget, WingetOperationResult } from "./types";

const TARGETS: BatchUpgradeTarget[] = [
  { id: "Git.Git", name: "Git", source: "winget" },
  { id: "Foo.Portable", name: "Foo Portable", source: "winget" },
  { id: "Bar.UpToDate", name: "Bar", source: "msstore" },
];

describe("upgradePackagesElevatedBatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    enrichFailureMessageMock.mockImplementation(async (result) => result);
  });

  it("interprets raw outputs, remaps no-applicable-update, and discloses --force retries", async () => {
    const started: Array<{ index: number; id: string }> = [];
    const completed: Array<{ index: number; id: string; result: WingetOperationResult }> = [];
    const pids: Array<number | null> = [];

    runWingetUpgradeBatchElevatedMock.mockImplementation(async (_targets, options) => {
      options.onChildPid?.(9001);
      await options.onPackageStart?.(0);
      await options.onPackageResult?.(0, { exitCode: 0, stdout: "Successfully installed", usedForce: false });

      await options.onPackageStart?.(1);
      await options.onPackageResult?.(1, { exitCode: 0, stdout: "Successfully installed", usedForce: true });

      await options.onPackageStart?.(2);
      await options.onPackageResult?.(2, {
        exitCode: -1978335212,
        stdout: "No installed package found matching input criteria.",
        usedForce: false,
      });

      options.onChildPid?.(null);
      return { uacDeclined: false, cancelled: false, completedCount: 3, exitCode: 0 };
    });

    const batch = await upgradePackagesElevatedBatch(TARGETS, {
      onChildPid: (pid) => pids.push(pid),
      onPackageStart: (index, target) => {
        started.push({ index, id: target.id });
      },
      onPackageComplete: (index, target, result) => {
        completed.push({ index, id: target.id, result });
      },
    });

    expect(batch).toEqual({ uacDeclined: false, cancelled: false, completedCount: 3, exitCode: 0 });
    expect(runWingetUpgradeBatchElevatedMock).toHaveBeenCalledTimes(1);
    const [, spawnOpts] = runWingetUpgradeBatchElevatedMock.mock.calls[0]!;
    expect(spawnOpts.flags).toContain("--silent");
    expect(spawnOpts.flags).toContain("--accept-package-agreements");

    expect(pids).toEqual([9001, null]);
    expect(started).toEqual([
      { index: 0, id: "Git.Git" },
      { index: 1, id: "Foo.Portable" },
      { index: 2, id: "Bar.UpToDate" },
    ]);
    expect(completed[0]?.result).toMatchObject({ success: true });
    expect(completed[0]?.result.message ?? "").not.toContain("used --force");
    expect(completed[1]?.result).toMatchObject({
      success: true,
      message: expect.stringMatching(/modified portable package, used --force/i),
    });
    expect(completed[2]?.result).toMatchObject({
      success: true,
      noop: true,
      message: "No applicable update",
    });
  });

  it("propagates UAC declined status without invoking per-package callbacks", async () => {
    runWingetUpgradeBatchElevatedMock.mockResolvedValue({
      uacDeclined: true,
      cancelled: false,
      completedCount: 0,
      exitCode: 1223,
    });

    const onPackageComplete = vi.fn();
    const batch = await upgradePackagesElevatedBatch(TARGETS, { onPackageComplete });

    expect(batch).toEqual({ uacDeclined: true, cancelled: false, completedCount: 0, exitCode: 1223 });
    expect(onPackageComplete).not.toHaveBeenCalled();
  });
});
