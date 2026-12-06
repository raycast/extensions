import { closeMainWindow, environment, getPreferenceValues, open, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import fs from "node:fs";
import path from "node:path";
import { hasAccessibility, launchEngine } from "swift:../../swift";
import { bestSweep, readHistory } from "./stats";

export type LockMode = "all" | "keyboard" | "trackpad";
export type OverlayMode = "map" | "black" | "white";

export interface CleanOptions {
  seconds?: number;
  lock?: LockMode;
  overlay?: OverlayMode;
  theme?: string;
}

export const historyFile = path.join(environment.supportPath, "history.jsonl");
const pidFile = path.join(environment.supportPath, "wipedown.pid");
const ACCESSIBILITY_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility";

/** Exit codes the engine uses when it stops right away. */
const ALREADY_RUNNING = 3;
const NO_ACCESS = 1;

export class EngineError extends Error {
  constructor(
    message: string,
    readonly kind: "accessibility" | "start",
  ) {
    super(message);
  }
}

export function runningPid(): number | undefined {
  try {
    const pid = Number(fs.readFileSync(pidFile, "utf8").trim());
    if (!pid) return undefined;
    process.kill(pid, 0);
    return pid;
  } catch {
    return undefined;
  }
}

export function resolveOptions(opts: CleanOptions): Required<CleanOptions> & { hold: number; sound: boolean } {
  const p = getPreferenceValues<Preferences>();
  const seconds = clamp(opts.seconds ?? Number(p.defaultSeconds), 5, 1800);
  return {
    seconds,
    lock: opts.lock ?? "all",
    overlay: opts.overlay ?? "map",
    theme: opts.theme || p.theme || "surprise",
    hold: Number(p.holdSeconds),
    sound: p.sound,
  };
}

/** The unlock hold time as the user set it, for hints ("hold both ⌘ for 2s"). */
export function holdLabel(): string {
  return `${resolveOptions({}).hold}s`;
}

/** Lock input and start a clean. Resolves once the engine is running (the clean itself runs on its own). */
export async function startClean(opts: CleanOptions = {}): Promise<void> {
  if (runningPid()) {
    await showHUD("Already cleaning");
    return;
  }
  const o = resolveOptions(opts);
  if (!(await hasAccessibility())) {
    throw new EngineError("Raycast needs Accessibility access to lock the keyboard and trackpad.", "accessibility");
  }

  const args = ["--seconds", String(o.seconds), "--hold", String(o.hold), "--lock", o.lock, "--overlay", o.overlay];
  args.push("--theme", o.theme, "--log", historyFile, "--pidfile", pidFile);
  if (o.sound) args.push("--sound");
  const pb = bestSweep(readHistory());
  if (pb) args.push("--pb", String(pb));

  fs.mkdirSync(environment.supportPath, { recursive: true });
  await closeMainWindow({ clearRootSearch: true });
  const early = await launchEngine(args);
  if (early === ALREADY_RUNNING) throw new EngineError("Wipedown is already running.", "start");
  if (early === NO_ACCESS) {
    throw new EngineError("Raycast needs Accessibility access to lock the keyboard and trackpad.", "accessibility");
  }
  if (early !== -1) throw new EngineError(`The engine stopped right away (exit ${early}).`, "start");
}

/** Run startClean and turn failures into a helpful toast. */
export async function startCleanWithFeedback(opts: CleanOptions = {}): Promise<void> {
  try {
    await startClean(opts);
  } catch (e) {
    if (e instanceof EngineError && e.kind === "accessibility") {
      await showFailureToast(e, {
        title: "Accessibility access needed",
        message: "System Settings → Privacy & Security → Accessibility → turn on Raycast",
        primaryAction: { title: "Open Accessibility Settings", onAction: () => open(ACCESSIBILITY_URL) },
      });
    } else {
      await showFailureToast(e, { title: "Couldn't start Wipedown" });
    }
  }
}

/** Parses "90", "90s", "2m", "1.5 min". Returns undefined when the input isn't a duration. */
export function parseSeconds(input?: string): number | undefined {
  if (!input?.trim()) return undefined;
  const m = input
    .trim()
    .toLowerCase()
    .match(/^(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds?|m|min|mins|minutes?)?$/);
  if (!m) return undefined;
  const n = Number(m[1]);
  return m[2]?.startsWith("m") ? n * 60 : n;
}

/** Shown when a duration can't be read; shared by the command and the AI tool. */
export const DURATION_HINT = "Enter seconds or minutes, such as 90 or 2m (up to 30 minutes).";

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : 120;
}

/** The live theme browser: full screen, ← → to flip worlds, type to try, Esc to close. Locks nothing. */
export async function browseThemes(theme?: string): Promise<void> {
  try {
    const start = theme && theme !== "surprise" ? theme : "greenhouse";
    const { sound } = resolveOptions({});
    const args = ["--browse", "--seconds", "600", "--theme", start, "--pidfile", pidFile];
    if (sound) args.push("--sound");
    fs.mkdirSync(environment.supportPath, { recursive: true });
    await closeMainWindow({ clearRootSearch: true });
    const early = await launchEngine(args);
    if (early === ALREADY_RUNNING) await showHUD("Wipedown is already running");
    else if (early !== -1) throw new EngineError(`The theme browser stopped right away (exit ${early}).`, "start");
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't open the theme browser" });
  }
}
