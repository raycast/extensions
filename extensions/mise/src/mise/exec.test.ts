import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { miseJson, observeCommands, runMise, type CommandEvent } from "./exec";
import type { MiseLocation } from "./locate";

const env = { PATH: "/usr/bin:/bin", MISE_YES: "1", NO_COLOR: "1" } as const;

describe("mise processes run from the home directory", () => {
  it("runMise", async () => {
    const result = await runMise({ path: "/bin/pwd", env }, []);
    expect(result.stdout.trim()).toBe(homedir());
  });

  it("miseJson", async () => {
    const location: MiseLocation = { path: "/bin/sh", env };
    const cwd = await miseJson(location, ["-c", 'printf \'"%s"\' "$PWD"', "--"], (raw) => raw as string);
    expect(cwd).toBe(homedir());
  });
});

const INNER = 'sleep 60 & echo $! > "$0"; wait';

// Stands in for a mise that runs a second mise that runs an installer: a shell, a shell in a process group of its
// own (set -m), and a `sleep`. Aborts the first and expects the `sleep` to be gone as well.
async function expectAbortStopsAll(start: (args: string[], signal: AbortSignal) => Promise<unknown>) {
  const dir = mkdtempSync(join(tmpdir(), "mise-abort-"));
  try {
    const controller = new AbortController();
    const pidFile = join(dir, "pid");
    const run = start(["-c", `set -m; sh -c '${INNER}' "$0" & wait`, pidFile, "--"], controller.signal);
    const pid = await vi.waitFor(() => {
      const started = Number(readFileSync(pidFile, "utf8"));
      expect(started).toBeGreaterThan(0);
      return started;
    });
    controller.abort();
    const [outcome] = await Promise.allSettled([run]);
    await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(/ESRCH/));
    return outcome;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("miseJson", () => {
  it("is stopped by the signal of its location, along with everything it started", async () => {
    const outcome = await expectAbortStopsAll((args, signal) =>
      miseJson({ path: "/bin/sh", env, signal }, args, (raw) => raw),
    );
    expect(outcome).toMatchObject({ status: "rejected", reason: { name: "AbortError" } });
  });

  it("hands the stderr of a successful run to the parser beside the JSON", async () => {
    const location: MiseLocation = { path: "/bin/sh", env };
    const parsed = await miseJson(
      location,
      ["-c", 'echo "mise WARN  careful" >&2; echo "{}"', "--"],
      (raw, stderr) => ({
        raw,
        stderr,
      }),
    );
    expect(parsed).toEqual({ raw: {}, stderr: "mise WARN  careful\n" });
  });
});

describe("miseJson okCodes", () => {
  const location: MiseLocation = { path: "/bin/sh", env };
  const exitWith = (code: number) => ["-c", `echo '{"found":true}'; exit ${code}`, "--"];

  it("parses the stdout of a run that exits with an accepted code", async () => {
    await expect(miseJson(location, exitWith(1), (raw) => raw, { okCodes: [1] })).resolves.toEqual({ found: true });
  });

  it("still rejects every other non-zero exit", async () => {
    await expect(miseJson(location, exitWith(2), (raw) => raw, { okCodes: [1] })).rejects.toThrow(/exited with 2/);
    await expect(miseJson(location, exitWith(1), (raw) => raw)).rejects.toThrow(/exited with 1/);
  });

  // `mise audit` exits 1 when OSV can't be reached too, with nothing on stdout.
  it("rejects with mise's error when an accepted code comes without a report", async () => {
    const run = miseJson(location, ["-c", "echo 'mise ERROR offline' >&2; exit 1", "--"], (raw) => raw, {
      okCodes: [1],
    });
    await expect(run).rejects.toMatchObject({ name: "MiseExitError", code: 1, stderr: "mise ERROR offline\n" });
  });
});

describe("observeCommands", () => {
  afterEach(() => observeCommands(undefined));

  it("reports the full command line, exit code and duration of every run", async () => {
    const events: CommandEvent[] = [];
    observeCommands((event) => events.push(event));

    await runMise({ path: "/bin/sh", env }, ["-c", "exit 3"]);
    await miseJson({ path: "/bin/sh", env }, ["-c", "echo 1", "--"], (raw) => raw);
    await expect(miseJson({ path: "/bin/sh", env }, ["-c", "exit 2", "--"], (raw) => raw)).rejects.toThrow();

    expect(events).toEqual([
      { args: ["-c", "exit 3"], code: 3, ms: expect.any(Number) },
      { args: ["-c", "echo 1", "--json", "--"], code: 0, ms: expect.any(Number) },
      { args: ["-c", "exit 2", "--json", "--"], code: 2, ms: expect.any(Number) },
    ]);
  });

  it("is silent again once the observer is cleared", async () => {
    const observer = vi.fn();
    observeCommands(observer);
    observeCommands(undefined);
    await runMise({ path: "/bin/pwd", env }, []);
    expect(observer).not.toHaveBeenCalled();
  });
});

describe("runMise", () => {
  it("is stopped by its signal, along with everything it started", async () => {
    const outcome = await expectAbortStopsAll((args, signal) => runMise({ path: "/bin/sh", env }, args, { signal }));
    // The shell can exit by itself once its child is gone, so its exit code varies.
    expect(outcome.status).toBe("fulfilled");
  });
});
