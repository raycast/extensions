import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { spawnMock } = vi.hoisted(() => ({
  spawnMock: vi.fn(),
}));

vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  return {
    ...actual,
    spawn: spawnMock,
  };
});

import { runWingetUpgradeBatchElevated } from "./spawn";

interface FakeChild extends EventEmitter {
  stdout: EventEmitter;
  stderr: EventEmitter;
}

function createFakeChild(): FakeChild {
  const child = new EventEmitter() as FakeChild;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  return child;
}

describe("runWingetUpgradeBatchElevated", () => {
  let originalTemp: string | undefined;
  let originalTmp: string | undefined;
  let tempRoot: string;

  beforeEach(() => {
    vi.clearAllMocks();
    originalTemp = process.env.TEMP;
    originalTmp = process.env.TMP;
    // Use a TEMP path containing spaces to verify space-safe elevation handling.
    tempRoot = mkdtempSync(join(tmpdir(), "winget elevated spaces-"));
    process.env.TEMP = tempRoot;
    process.env.TMP = tempRoot;
  });

  afterEach(() => {
    if (originalTemp === undefined) delete process.env.TEMP;
    else process.env.TEMP = originalTemp;
    if (originalTmp === undefined) delete process.env.TMP;
    else process.env.TMP = originalTmp;
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it("passes fixed helper code via -EncodedCommand with no runner.ps1, hashes manifest.json, and tracks helperPid", async () => {
    const helperPids: Array<number | null> = [];
    const childPids: Array<number | null> = [];
    const completed: Array<{ index: number; exitCode: number; stdout: string }> = [];

    spawnMock.mockImplementation((_exe: string, args: string[]) => {
      const child = createFakeChild();
      queueMicrotask(() => {
        const command = args.at(-1) ?? "";
        expect(command).toContain("-EncodedCommand");
        expect(command).not.toContain("'-File'");

        const encodedMatch = command.match(/'-EncodedCommand',\s*'([A-Za-z0-9+/=]+)'/);
        expect(encodedMatch).not.toBeNull();
        const decodedScript = Buffer.from(encodedMatch![1]!, "base64").toString("utf16le");
        const manifestMatch = decodedScript.match(/\$ManifestPath = '([^']+)'/);
        const hashMatch = decodedScript.match(/\$ExpectedManifestSha256 = '([0-9a-f]{64})'/);
        expect(manifestMatch).not.toBeNull();
        expect(hashMatch).not.toBeNull();

        const manifestPath = manifestMatch![1]!;
        const batchDir = join(manifestPath, "..");
        expect(existsSync(join(batchDir, "runner.ps1"))).toBe(false);

        const rawManifest = readFileSync(manifestPath);
        const actualHash = createHash("sha256").update(rawManifest).digest("hex");
        expect(actualHash).toBe(hashMatch![1]!);

        const manifest = JSON.parse(rawManifest.toString("utf-8")) as {
          eventsFile: string;
          logsDir: string;
        };
        const logFile = join(manifest.logsDir, "pkg-0.log");
        writeFileSync(logFile, "Successfully installed\n", "utf-8");

        child.stdout.emit("data", Buffer.from("ELEVATED_PID=8888\r\n", "utf-8"));
        writeFileSync(
          manifest.eventsFile,
          [
            JSON.stringify({ type: "batch_started" }),
            JSON.stringify({ type: "starting", index: 0 }),
            JSON.stringify({ type: "pid", index: 0, pid: 4444 }),
            JSON.stringify({ type: "done", index: 0, exitCode: 0, usedForce: false, logFile }),
          ].join("\n") + "\n",
          "utf-8",
        );

        child.emit("close", 0);
      });
      return child;
    });

    const result = await runWingetUpgradeBatchElevated([{ id: "Git.Git", name: "Git", source: "winget" }], {
      flags: ["--silent"],
      onHelperPid: (pid) => helperPids.push(pid),
      onChildPid: (pid) => childPids.push(pid),
      onPackageResult: (index, raw) => {
        completed.push({ index, exitCode: raw.exitCode, stdout: raw.stdout });
      },
    });

    expect(result).toEqual({
      uacDeclined: false,
      cancelled: false,
      completedCount: 1,
      exitCode: 0,
    });
    expect(helperPids).toEqual([8888, null, null]);
    expect(childPids).toEqual([4444, null, null, null]);
    expect(completed).toEqual([{ index: 0, exitCode: 0, stdout: "Successfully installed" }]);
  });

  it("stops the batch cleanly on callback write error while still draining pid cleanup and rethrowing after exit", async () => {
    const helperPids: Array<number | null> = [];
    const childPids: Array<number | null> = [];
    let stopFlagObserved = false;

    spawnMock.mockImplementation((_exe: string, args: string[]) => {
      const child = createFakeChild();
      queueMicrotask(() => {
        const command = args.at(-1) ?? "";
        const encodedMatch = command.match(/'-EncodedCommand',\s*'([A-Za-z0-9+/=]+)'/);
        const decodedScript = Buffer.from(encodedMatch![1]!, "base64").toString("utf16le");
        const manifestMatch = decodedScript.match(/\$ManifestPath = '([^']+)'/);
        const manifest = JSON.parse(readFileSync(manifestMatch![1]!, "utf-8")) as {
          eventsFile: string;
          logsDir: string;
          stopFile: string;
        };
        mkdirSync(manifest.logsDir, { recursive: true });

        child.stdout.emit("data", Buffer.from("ELEVATED_PID=9999\r\n", "utf-8"));
        writeFileSync(
          manifest.eventsFile,
          [
            JSON.stringify({ type: "batch_started" }),
            JSON.stringify({ type: "starting", index: 0 }),
            JSON.stringify({ type: "pid", index: 0, pid: 5555 }),
            JSON.stringify({ type: "done", index: 0, exitCode: 0 }),
            JSON.stringify({ type: "starting", index: 1 }),
            JSON.stringify({ type: "pid", index: 1, pid: 6666 }),
            JSON.stringify({ type: "done", index: 1, exitCode: 0 }),
          ].join("\n") + "\n",
          "utf-8",
        );

        setTimeout(() => {
          stopFlagObserved = existsSync(manifest.stopFile);
          child.emit("close", 0);
        }, 350);
      });
      return child;
    });

    await expect(
      runWingetUpgradeBatchElevated(
        [
          { id: "Pkg.One", name: "Pkg One", source: "winget" },
          { id: "Pkg.Two", name: "Pkg Two", source: "winget" },
        ],
        {
          flags: ["--silent"],
          onHelperPid: (pid) => helperPids.push(pid),
          onChildPid: (pid) => childPids.push(pid),
          onPackageResult: () => {
            throw new Error("Index lock timeout");
          },
        },
      ),
    ).rejects.toThrow("Index lock timeout");

    expect(stopFlagObserved).toBe(true);
    expect(helperPids[0]).toBe(9999);
    expect(helperPids.at(-1)).toBeNull();
    expect(childPids).toContain(5555);
    expect(childPids).toContain(6666);
    expect(childPids.at(-1)).toBeNull();
  });

  it("handles async callback rejections and pid callback throws without unhandled rejections", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    let stopFlagObserved = false;
    spawnMock.mockImplementation((_exe: string, args: string[]) => {
      const child = createFakeChild();
      queueMicrotask(() => {
        const command = args.at(-1) ?? "";
        const encodedMatch = command.match(/'-EncodedCommand',\s*'([A-Za-z0-9+/=]+)'/);
        const decodedScript = Buffer.from(encodedMatch![1]!, "base64").toString("utf16le");
        const manifestMatch = decodedScript.match(/\$ManifestPath = '([^']+)'/);
        const manifest = JSON.parse(readFileSync(manifestMatch![1]!, "utf-8")) as {
          eventsFile: string;
          logsDir: string;
          stopFile: string;
        };
        mkdirSync(manifest.logsDir, { recursive: true });
        writeFileSync(
          manifest.eventsFile,
          [
            JSON.stringify({ type: "batch_started" }),
            JSON.stringify({ type: "starting", index: 0 }),
            JSON.stringify({ type: "pid", index: 0, pid: 7777 }),
            JSON.stringify({ type: "done", index: 0, exitCode: 0 }),
          ].join("\n") + "\n",
          "utf-8",
        );

        setTimeout(() => {
          stopFlagObserved = existsSync(manifest.stopFile);
          child.emit("close", 0);
        }, 300);
      });
      return child;
    });

    try {
      await expect(
        runWingetUpgradeBatchElevated([{ id: "Pkg.Async", name: "Pkg Async", source: "winget" }], {
          flags: ["--silent"],
          onChildPid: (pid) => {
            if (pid !== null) {
              throw new Error("PID lock write failed");
            }
          },
          onPackageResult: async () => {
            await Promise.reject(new Error("Async result error"));
          },
        }),
      ).rejects.toThrow("PID lock write failed");

      expect(stopFlagObserved).toBe(true);
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});
