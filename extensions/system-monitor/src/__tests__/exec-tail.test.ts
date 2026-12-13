import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { execTail } from "../lib/exec";

const node = process.execPath;

describe("execTail", () => {
  it("rejects promptly when a child ignores SIGTERM", async () => {
    const start = Date.now();
    await expect(
      execTail(node, ["-e", "process.on('SIGTERM', () => {}); setTimeout(() => {}, 30000);"], 500, 1000),
    ).rejects.toThrow(/timed out after 1000ms/);
    expect(Date.now() - start).toBeLessThan(5000);
  }, 10000);

  it("rejects promptly when a grandchild holds stdout open", async () => {
    const start = Date.now();
    // The grandchild writes its PID to a temp file so this test can stop it
    // in `finally`: without this, `sleep 30` keeps running for ~24s after
    // the assertion finishes.
    const pidFile = join(tmpdir(), `exec-tail-grandchild-${process.pid}.pid`);
    process.env.EXEC_TAIL_GRANDCHILD_PID_FILE = pidFile;
    try {
      await expect(
        execTail(
          node,
          [
            "-e",
            "const { spawn } = require('child_process'); const fs = require('fs'); " +
              "const g = spawn('sleep', ['30'], { stdio: 'inherit' }); " +
              "fs.writeFileSync(process.env.EXEC_TAIL_GRANDCHILD_PID_FILE, String(g.pid));",
          ],
          500,
          1000,
        ),
      ).rejects.toThrow(/timed out after 1000ms/);
      expect(Date.now() - start).toBeLessThan(10000);
    } finally {
      delete process.env.EXEC_TAIL_GRANDCHILD_PID_FILE;
      try {
        const pid = Number(readFileSync(pidFile, "utf8"));
        if (pid) process.kill(pid, "SIGKILL");
      } catch {
        // Grandchild already gone, or its PID was never written.
      }
      rmSync(pidFile, { force: true });
    }
  }, 15000);

  it("still resolves with tailed stdout for a well-behaved command", async () => {
    const output = await execTail(node, ["-e", "console.log('one'); console.log('two'); console.log('three');"], 2);
    expect(output).toBe("two\nthree");
  });

  it("still rejects when a command exits non-zero", async () => {
    await expect(execTail(node, ["-e", "process.exit(3);"])).rejects.toThrow("exited with code 3");
  });
});
