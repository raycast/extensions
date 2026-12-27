// Run with: npx tsx src/stop-child.test.ts
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { stopChild } from "./stop-child";

const MISSING = "/nonexistent/listcals";

/**
 * The scenarios that can signal a whole process group run in a child of this test that leads a
 * group of its own (detached), so a failure can only take that child down, never the test runner
 * or the terminal around it.
 */
async function isolated(scenario: "raw" | "guarded") {
  const child = spawn(process.execPath, [...process.execArgv, process.argv[1], scenario], {
    detached: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  // A hung scenario is killed with its whole group, which holds nothing but the scenario.
  const timer = setTimeout(() => process.kill(-(child.pid as number), "SIGKILL"), 5000);
  const [status, signal] = await new Promise<[number | null, NodeJS.Signals | null]>((resolve) =>
    child.once("close", (code, sig) => resolve([code, sig])),
  );
  clearTimeout(timer);
  return { status, signal, out };
}

function scenario(kind: string) {
  // Refuse to run unless this process leads its own group, so a group signal can't escape it.
  const pgid = Number(execFileSync("/bin/ps", ["-o", "pgid=", "-p", String(process.pid)], { encoding: "utf8" }));
  if (pgid !== process.pid) {
    console.log(`not isolated: pgid ${pgid}, pid ${process.pid}`);
    process.exit(3);
  }
  const child = spawn(MISSING, ["--watch"], { stdio: ["pipe", "pipe", "ignore"] });
  child.on("error", () => undefined);
  // Stop it at once, before Node has reported the failed spawn: what an effect cleanup can do.
  child.stdin?.end();
  if (kind === "raw") child.kill();
  else stopChild(child);
  setTimeout(() => console.log("survived"), 200);
}

async function exited(child: ReturnType<typeof spawn>) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise((resolve) => child.once("exit", resolve));
}

/** Runs `stop` with the child's kill() replaced by a counter, and returns how often it was called. */
function killsDuring(child: ReturnType<typeof spawn>, stop: () => void): number {
  let calls = 0;
  const real = child.kill.bind(child);
  child.kill = () => {
    calls++;
    return false;
  };
  try {
    stop();
  } finally {
    child.kill = real;
  }
  return calls;
}

const cases: [string, () => void | Promise<void>][] = [
  [
    "a raw kill() right after a failed spawn signals the caller's own process group",
    async () => {
      // Guards the test itself: if Node stops doing this, the next case proves nothing.
      const r = await isolated("raw");
      assert.equal(r.signal, "SIGTERM");
      assert.ok(!r.out.includes("survived"));
    },
  ],
  [
    "stopChild right after a failed spawn signals nothing",
    async () => {
      const r = await isolated("guarded");
      assert.equal(r.signal, null);
      assert.equal(r.status, 0);
      assert.ok(r.out.includes("survived"));
    },
  ],
  [
    "stopChild stops a running child",
    async () => {
      const child = spawn("/bin/sleep", ["30"]);
      await new Promise((resolve) => child.once("spawn", resolve));
      stopChild(child);
      await exited(child);
      assert.equal(child.signalCode, "SIGTERM");
    },
  ],
  [
    "stopChild on a child that already exited doesn't signal it",
    async () => {
      const child = spawn("/usr/bin/true");
      await exited(child);
      assert.equal(
        killsDuring(child, () => stopChild(child)),
        0,
      );
    },
  ],
  [
    "stopChild after a failed spawn has been reported doesn't signal it",
    async () => {
      const child = spawn(MISSING);
      await new Promise((resolve) => child.once("error", resolve));
      assert.equal(child.pid, undefined);
      assert.equal(
        killsDuring(child, () => stopChild(child)),
        0,
      );
    },
  ],
];

async function main() {
  let failed = 0;
  for (const [name, check] of cases) {
    try {
      await check();
      console.log("ok  ", name);
    } catch (e) {
      failed++;
      console.log("FAIL", name, "\n     ", (e as Error).message);
    }
  }
  process.exit(failed ? 1 : 0);
}

const inner = process.argv[2];
if (inner === "raw" || inner === "guarded") scenario(inner);
else main();
