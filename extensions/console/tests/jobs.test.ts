import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import {
  cleanOutput,
  type JobState,
  listJobs,
  pickShell,
  readOutput,
  readState,
  startJob,
  stopJob,
} from "../src/lib/jobs.ts";

let base = "";
before(async () => {
  base = await realpath(await mkdtemp(path.join(tmpdir(), "console ğ-")));
});
after(() => rm(base, { recursive: true, force: true }));

async function finish(root: string, command: string, shell: string): Promise<JobState & { text: string }> {
  const job = await startJob(root, command, base, { shell });
  for (let i = 0; i < 100; i++) {
    const state = await readState(root, job);
    if (state.status !== "running") return { ...state, text: readOutput(root, job.id).text };
    await sleep(50);
  }
  throw new Error(`timeout: ${command}`);
}

describe("jobs", { concurrency: true }, () => {
  for (const shell of ["/bin/zsh", "/bin/bash"]) {
    test(`${shell} runs commands exactly as typed`, async () => {
      const root = path.join(base, path.basename(shell));
      const run = (command: string) => finish(root, command, shell);
      assert.equal((await run("echo one; sleep 0.1; echo two >&2; echo three")).text, "one\ntwo\nthree");
      assert.equal((await run("echo 'a b c' | awk '{print $2}'")).text, "b");
      assert.equal((await run(`X=5; echo "$X \`echo in\` \\"q\\"" 'ğüş'`)).text, '5 in "q" ğüş');
      assert.equal((await run("echo hi # comment")).text, "hi");
      const failed = await run("echo oops; exit 3");
      assert.deepEqual([failed.status, failed.exitCode], ["failed", 3]);
      assert.equal((await run("echo 'unclosed")).status, "failed");
      assert.equal((await run("cat")).status, "done", "commands that wait for input must not hang");
      assert.equal((await run("mkdir -p 'a b' && cd 'a b'")).endCwd, path.join(base, "a b"));
      assert.equal((await run("echo $RC_COMMAND$RC_DIR")).text, "", "internal variables must not leak");
      assert.equal((await listJobs(root)).length, 9);
    });

    test(`${shell} stops the whole pipeline`, { timeout: 8000 }, async () => {
      const root = path.join(base, `stop-${path.basename(shell)}`);
      const job = await startJob(root, "echo start; sleep 6 | cat", base, { shell });
      while (!readOutput(root, job.id).text) await sleep(50);
      const start = Date.now();
      await stopJob(root, job);
      assert.ok(Date.now() - start < 2500);
      assert.equal((await readState(root, job)).status, "stopped");
      await sleep(50);
      assert.throws(() => process.kill(-job.pid, 0), "no process of the group may survive");
    });
  }

  test("a job from before a restart never touches the process that has its ID now", async () => {
    const root = path.join(base, "restart");
    const job = { ...(await startJob(root, "sleep 5", base, { shell: "/bin/zsh" })), startedAt: 1 };
    assert.equal((await readState(root, job)).status, "stopped");
    await stopJob(root, job);
    process.kill(-job.pid, 0); // Throws when the process group is gone.
    process.kill(-job.pid, "SIGKILL");
  });

  test("a folder behind a symbolic link keeps its name", async () => {
    const root = path.join(base, "link");
    const job = await startJob(root, "pwd", "/tmp", { shell: "/bin/zsh" });
    while ((await readState(root, job)).status === "running") await sleep(50);
    assert.equal((await readState(root, job)).endCwd, "/tmp");
  });

  test("a missing folder is a clear error", async () => {
    await assert.rejects(startJob(base, "ls", path.join(base, "nope")), /Folder not found/);
  });
});

test("only shells the wrapper supports are used", () => {
  assert.equal(pickShell("/opt/homebrew/bin/bash"), "/opt/homebrew/bin/bash");
  assert.equal(pickShell("/opt/homebrew/bin/fish"), "/bin/zsh");
});

test("colors and redrawn lines are cleaned", () => {
  assert.equal(cleanOutput("\u001b[32mok\u001b[0m\r\n10%\r50%\r100%\ndone\n\n"), "ok\n100%\ndone");
});
