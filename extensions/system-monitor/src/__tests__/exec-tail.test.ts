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
    await expect(
      execTail(
        node,
        ["-e", "const { spawn } = require('child_process'); spawn('sleep', ['30'], { stdio: 'inherit' });"],
        500,
        1000,
      ),
    ).rejects.toThrow(/timed out after 1000ms/);
    expect(Date.now() - start).toBeLessThan(10000);
  }, 15000);

  it("still resolves with tailed stdout for a well-behaved command", async () => {
    const output = await execTail(node, ["-e", "console.log('one'); console.log('two'); console.log('three');"], 2);
    expect(output).toBe("two\nthree");
  });

  it("still rejects when a command exits non-zero", async () => {
    await expect(execTail(node, ["-e", "process.exit(3);"])).rejects.toThrow("exited with code 3");
  });
});
