import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  upgradePackagesElevatedBatchMock,
  patchMutableMock,
  loadIndexMock,
  markUpgradeFailedMock,
  markUpdateNotApplicableMock,
  registerHelperPidMock,
  registerWingetPidMock,
} = vi.hoisted(() => ({
  upgradePackagesElevatedBatchMock: vi.fn(),
  patchMutableMock: vi.fn(),
  loadIndexMock: vi.fn(),
  markUpgradeFailedMock: vi.fn(),
  markUpdateNotApplicableMock: vi.fn(),
  registerHelperPidMock: vi.fn(),
  registerWingetPidMock: vi.fn(),
}));

vi.mock("@raycast/api", () => ({
  confirmAlert: vi.fn(async () => true),
  environment: { supportPath: "/tmp/winget-runner-test" },
  getPreferenceValues: vi.fn(() => ({ elevateUpgradeAll: false })),
  showToast: vi.fn(async () => ({})),
  Toast: { Style: { Animated: "animated", Success: "success", Failure: "failure" } },
}));

vi.mock("../cli/commands", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../cli/commands")>();
  return {
    ...actual,
    upgradePackagesElevatedBatch: upgradePackagesElevatedBatchMock,
  };
});

vi.mock("./index-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./index-store")>();
  return {
    ...actual,
    loadIndex: loadIndexMock,
    markUpdateNotApplicable: markUpdateNotApplicableMock,
    markUpgradeFailed: markUpgradeFailedMock,
    patchMutable: patchMutableMock,
  };
});

vi.mock("./lock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lock")>();
  return {
    ...actual,
    registerHelperPid: registerHelperPidMock,
    registerWingetPid: registerWingetPidMock,
  };
});

import type { PackageTarget } from "./operations";
import { runElevatedBulkUpgrade } from "./runner";

const indexPaths = {
  indexPath: "/tmp/winget-runner-test/index.json",
  writeLockPath: "/tmp/winget-runner-test/index.lock",
};
const lockPath = "/tmp/winget-runner-test/op.lock";
const targets: PackageTarget[] = [
  { id: "Git.Git", name: "Git", source: "winget" },
  { id: "Acme.Skipped", name: "Skipped App", source: "winget" },
  { id: "Acme.Broken", name: "Broken App", source: "winget" },
];

describe("runElevatedBulkUpgrade", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadIndexMock.mockReturnValue({
      upgradable: [
        { id: "Git.Git", name: "Git", version: "2.40.0", available: "2.41.0", source: "winget" },
        { id: "Acme.Skipped", name: "Skipped App", version: "1.0.0", available: "1.1.0", source: "winget" },
        { id: "Acme.Broken", name: "Broken App", version: "3.0.0", available: "3.1.0", source: "winget" },
      ],
      installed: [],
      pinned: [],
      notApplicable: {},
      failedUpgrades: {},
    });
  });

  it("handles UAC decline without marking packages as failed", async () => {
    upgradePackagesElevatedBatchMock.mockResolvedValue({
      uacDeclined: true,
      cancelled: false,
      completedCount: 0,
      exitCode: 1223,
    });

    const publish = vi.fn();
    const succeededTargets: PackageTarget[] = [];
    const controller = new AbortController();

    const result = await runElevatedBulkUpgrade(
      targets,
      publish,
      indexPaths,
      lockPath,
      "op-1",
      () => false,
      controller.signal,
      succeededTargets,
    );

    expect(result).toEqual({
      success: false,
      exitCode: 1223,
      message: "Cancelled in the UAC prompt",
    });
    expect(markUpgradeFailedMock).not.toHaveBeenCalled();
    expect(patchMutableMock).not.toHaveBeenCalled();
    expect(succeededTargets).toEqual([]);
    expect(registerWingetPidMock).toHaveBeenCalledWith(lockPath, "op-1", null);
  });

  it("continues after partial failures, records failed/skipped rows, and patches succeeded rows", async () => {
    upgradePackagesElevatedBatchMock.mockImplementation(async (batchTargets, options) => {
      options.onHelperPid?.(7777);
      options.onChildPid?.(1111);
      await options.onPackageStart?.(0, batchTargets[0]!);
      await options.onPackageComplete?.(0, batchTargets[0]!, { success: true, exitCode: 0 });

      await options.onPackageStart?.(1, batchTargets[1]!);
      await options.onPackageComplete?.(1, batchTargets[1]!, {
        success: true,
        noop: true,
        message: "No applicable update",
      });

      await options.onPackageStart?.(2, batchTargets[2]!);
      await options.onPackageComplete?.(2, batchTargets[2]!, {
        success: false,
        exitCode: 1603,
        message: "Installer failed",
      });
      options.onChildPid?.(null);

      return { uacDeclined: false, cancelled: false, completedCount: 3, exitCode: 0 };
    });

    const publish = vi.fn();
    const succeededTargets: PackageTarget[] = [];
    const controller = new AbortController();

    const result = await runElevatedBulkUpgrade(
      targets,
      publish,
      indexPaths,
      lockPath,
      "op-2",
      () => false,
      controller.signal,
      succeededTargets,
    );

    expect(result).toEqual({ success: false, message: "Failed: Broken App" });
    expect(succeededTargets).toEqual([targets[0]]);
    expect(patchMutableMock).toHaveBeenCalledTimes(1);
    expect(markUpdateNotApplicableMock).toHaveBeenCalledTimes(1);
    expect(markUpgradeFailedMock).toHaveBeenCalledTimes(1);
    expect(registerHelperPidMock).toHaveBeenCalledWith(lockPath, "op-2", 7777);
    expect(registerHelperPidMock).toHaveBeenCalledWith(lockPath, "op-2", null);
    expect(registerWingetPidMock).toHaveBeenCalledWith(lockPath, "op-2", 1111);
    expect(registerWingetPidMock).toHaveBeenCalledWith(lockPath, "op-2", null);

    const lastPublish = publish.mock.calls.at(-1)?.[0];
    expect(lastPublish?.bulk).toMatchObject({
      index: 3,
      total: 3,
      succeeded: 1,
      skipped: 1,
      failed: 1,
      failedNames: ["Broken App"],
    });
  });

  it("marks uncompleted packages as failed if the elevated batch runner exits early", async () => {
    upgradePackagesElevatedBatchMock.mockImplementation(async (batchTargets, options) => {
      await options.onPackageComplete?.(0, batchTargets[0]!, { success: true, exitCode: 0 });
      return { uacDeclined: false, cancelled: false, completedCount: 1, exitCode: 1 };
    });

    const publish = vi.fn();
    const controller = new AbortController();

    const result = await runElevatedBulkUpgrade(
      targets,
      publish,
      indexPaths,
      lockPath,
      "op-3",
      () => false,
      controller.signal,
    );

    expect(result).toEqual({ success: false, message: "Failed: Skipped App, Broken App" });
    const lastPublish = publish.mock.calls.at(-1)?.[0];
    expect(lastPublish?.bulk?.failedDetails).toEqual([
      "Skipped App: Elevated batch runner exited unexpectedly (exit code 1)",
      "Broken App: Elevated batch runner exited unexpectedly (exit code 1)",
    ]);
  });

  it("returns cancelled when aborted before completion", async () => {
    upgradePackagesElevatedBatchMock.mockResolvedValue({
      uacDeclined: false,
      cancelled: true,
      completedCount: 1,
      exitCode: 0,
    });

    const publish = vi.fn();
    const controller = new AbortController();
    controller.abort();

    const result = await runElevatedBulkUpgrade(
      targets,
      publish,
      indexPaths,
      lockPath,
      "op-4",
      () => true,
      controller.signal,
    );

    expect(result).toEqual({
      success: false,
      cancelled: true,
      message: "Operation was cancelled",
    });
  });
});
