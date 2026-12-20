// tests/jobs-process.test.ts
import { describe, it, expect } from "vitest";
import { spawn } from "node:child_process";
import { isSameProcess, killIdentified, processStartTime, selfRef } from "../src/lib/jobs/process";

const sleeper = () =>
  spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], {
    stdio: "ignore",
    detached: process.platform !== "win32",
  });
const exited = (child: ReturnType<typeof sleeper>) => new Promise((resolve) => child.once("exit", resolve));

describe("process identity", () => {
  it("reads the same start time twice for one process", async () => {
    const first = await processStartTime(process.pid);
    expect(first).toBeTruthy();
    expect(await processStartTime(process.pid)).toBe(first);
    expect(await isSameProcess(await selfRef())).toBe("same");
  });
  it("tells a recycled or dead pid apart", async () => {
    const child = sleeper();
    const startedAt = (await processStartTime(child.pid!))!;
    expect(await isSameProcess({ pid: child.pid!, startedAt: "Thu Jan  1 00:00:00 1970" })).toBe("different");
    child.kill("SIGKILL");
    await exited(child);
    expect(await isSameProcess({ pid: child.pid!, startedAt })).toBe("different");
  });
  it("does not signal a process whose start time does not match", async () => {
    const child = sleeper();
    expect(await killIdentified({ pid: child.pid!, startedAt: "Thu Jan  1 00:00:00 1970" })).toBe(false);
    expect(child.exitCode).toBeNull();
    const startedAt = (await processStartTime(child.pid!))!;
    expect(await killIdentified({ pid: child.pid!, startedAt })).toBe(true);
    await exited(child);
  });
  it("treats an unrecorded start time as unknown, and does not signal", async () => {
    const child = sleeper();
    expect(await isSameProcess({ pid: child.pid!, startedAt: "" })).toBe("unknown");
    expect(await killIdentified({ pid: child.pid!, startedAt: "" })).toBe(false);
    child.kill("SIGKILL");
    await exited(child);
  });
});
