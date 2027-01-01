import { execFile, spawn } from "child_process";
import fs from "fs";
import { writeJsonAtomic } from "@/lib/fs-utils";
import type { AutonomousLimits } from "@/lib/cli";
import type { ThinkingLevel } from "@/lib/preferences";
import { captureIdentity } from "@/lib/process";
import { isWindows } from "@/lib/platform";
import { getSettings } from "@/lib/preferences";
import { assertAllowedFolder } from "@/lib/projects";
import { newRunId, readRun, runDir, runFiles } from "@/lib/runs/store";
import { supervisorRuntime, supervisorScript } from "@/lib/runs/supervisor";
import type { GoalState, RunKind, RunLink, RunMeta, RunView } from "@/lib/runs/types";
import { getSpawnEnv } from "@/lib/shell-env";

export class LaunchError extends Error {}

export interface LaunchSpec {
  kind: RunKind;
  /** Must already be checked with assertAllowedFolder; checked again here. */
  cwd: string;
  objective: string;
  args: string[];
  tokenBudget?: number;
  gates?: string[];
  limits?: AutonomousLimits;
  model?: string;
  thinking?: ThinkingLevel;
  continues?: RunLink;
  startGoal?: GoalState;
}

async function assertBinary(binary: string): Promise<void> {
  try {
    const stat = await fs.promises.stat(binary);
    if (!stat.isFile()) throw new Error();
  } catch {
    throw new LaunchError(
      `Unharnessed was not found at ${binary}. Install it or set the Unharnessed Binary preference.`,
    );
  }
}

/** Ends a run that was just started but could not be recorded, so no agent runs untracked. */
async function abortLaunch(pid: number): Promise<void> {
  try {
    if (isWindows) {
      await new Promise<void>((resolve) => execFile("taskkill", ["/PID", String(pid), "/T", "/F"], () => resolve()));
    } else {
      // The child leads its own process group (detached): end the whole group.
      process.kill(-pid, "SIGTERM");
    }
  } catch {
    // Already gone.
  }
}

/**
 * Starts a run detached from Raycast, so closing Raycast never stops it. With a
 * usable Node runtime the supervisor owns the run; otherwise Unharnessed runs
 * directly with its output redirected to the run folder.
 */
export async function launchRun(spec: LaunchSpec): Promise<RunView> {
  const cwd = await assertAllowedFolder(spec.cwd);
  // Unharnessed works in the --cwd it is given: it must be the folder just checked.
  const cwdIndex = spec.args.indexOf("--cwd");
  if (cwdIndex === -1 || spec.args[cwdIndex + 1] !== cwd) {
    throw new LaunchError("The run's --cwd does not match the checked project folder.");
  }
  const { binary } = getSettings();
  await assertBinary(binary);
  const env = await getSpawnEnv();

  const id = newRunId();
  const dir = runDir(id);
  await fs.promises.mkdir(dir, { recursive: true });

  const runtime = supervisorRuntime();
  let pid: number | undefined;

  if (runtime) {
    // The supervisor's own output goes to a file, so a crash leaves a trace.
    const log = fs.openSync(runFiles.supervisorLog(dir), "a");
    try {
      const child = spawn(runtime, [supervisorScript(), dir, binary, ...spec.args], {
        cwd,
        env,
        detached: true,
        stdio: ["ignore", log, log],
        windowsHide: true,
      });
      child.on("error", () => undefined);
      pid = child.pid;
      child.unref();
    } finally {
      fs.closeSync(log);
    }
  } else {
    const out = fs.openSync(runFiles.events(dir), "a");
    const err = fs.openSync(runFiles.stderr(dir), "a");
    try {
      const child = spawn(binary, spec.args, {
        cwd,
        env,
        detached: true,
        stdio: ["ignore", out, err],
        windowsHide: true,
      });
      child.on("error", () => undefined);
      pid = child.pid;
      child.unref();
    } finally {
      fs.closeSync(out);
      fs.closeSync(err);
    }
  }

  if (!pid) {
    await fs.promises.rm(dir, { recursive: true, force: true });
    throw new LaunchError("Unharnessed could not be started.");
  }

  const startedPid = pid;
  try {
    const meta: RunMeta = {
      version: 1,
      id,
      kind: spec.kind,
      createdAt: new Date().toISOString(),
      cwd,
      objective: spec.objective.trim(),
      tokenBudget: spec.tokenBudget,
      gates: spec.gates,
      limits: spec.limits ? { ...spec.limits } : undefined,
      model: spec.model,
      thinking: spec.thinking,
      binary,
      args: spec.args,
      pid,
      identity: await captureIdentity(pid, runtime ?? binary),
      supervised: Boolean(runtime),
      continues: spec.continues,
      startGoal: spec.startGoal,
    };
    await writeJsonAtomic(runFiles.meta(dir), meta);
  } catch (error) {
    // Without meta.json the run would be invisible to the extension and impossible to stop.
    await abortLaunch(startedPid);
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    throw new LaunchError(
      `The run could not be recorded, so it was stopped: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const run = await readRun(id);
  if (!run) throw new LaunchError("The run started but its record could not be read.");
  return run;
}
