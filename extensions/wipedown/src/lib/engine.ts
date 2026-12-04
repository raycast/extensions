import { closeMainWindow, environment, getPreferenceValues, open, showHUD, showToast, Toast } from "@raycast/api";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { bestSweep, readHistory } from "./stats";

const run = promisify(execFile);

export type LockMode = "all" | "keyboard" | "trackpad";
export type OverlayMode = "map" | "black" | "white";

export interface CleanOptions {
  seconds?: number;
  lock?: LockMode;
  overlay?: OverlayMode;
  theme?: string;
}

interface Prefs {
  defaultSeconds?: string;
  theme?: string;
  holdSeconds?: string;
  sound?: boolean;
}

const SOURCE = path.join(environment.assetsPath, "wipedown.swift");
export const historyFile = path.join(environment.supportPath, "history.jsonl");
const pidFile = path.join(environment.supportPath, "wipedown.pid");
const ACCESSIBILITY_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility";

export class EngineError extends Error {
  constructor(
    message: string,
    readonly kind: "no-compiler" | "build" | "accessibility" | "start",
  ) {
    super(message);
  }
}

/**
 * The engine ships as Swift source and is compiled on this Mac the first time it runs
 * (and again only when the source changes). No prebuilt binary is bundled.
 */
export async function ensureEngine(): Promise<string> {
  fs.mkdirSync(environment.supportPath, { recursive: true });
  const source = fs.readFileSync(SOURCE);
  const hash = createHash("sha256").update(source).digest("hex").slice(0, 12);
  const bin = path.join(environment.supportPath, `wipedown-${hash}`);
  if (fs.existsSync(bin)) return bin;

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Building the cleaning engine…",
    message: "First run only, about 20 seconds",
  });
  const tmp = `${bin}.tmp-${process.pid}`;
  try {
    await run("/usr/bin/xcrun", ["swiftc", "-O", "-swift-version", "5", SOURCE, "-o", tmp], { timeout: 240_000 });
    fs.renameSync(tmp, bin);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    const text = String((e as { stderr?: string }).stderr ?? e);
    if (/xcode-select|developer path|xcrun: error/i.test(text)) {
      throw new EngineError("Wipedown needs Apple's Command Line Tools to build its engine.", "no-compiler");
    }
    throw new EngineError(text.split("\n").find((l) => l.includes("error")) ?? "The engine failed to build.", "build");
  } finally {
    toast.hide();
  }
  for (const f of fs.readdirSync(environment.supportPath)) {
    if (f.startsWith("wipedown-") && path.join(environment.supportPath, f) !== bin) {
      fs.rmSync(path.join(environment.supportPath, f), { force: true });
    }
  }
  return bin;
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
  const p = getPreferenceValues<Prefs>();
  const seconds = clamp(opts.seconds ?? Number(p.defaultSeconds ?? 120), 5, 1800);
  return {
    seconds,
    lock: opts.lock ?? "all",
    overlay: opts.overlay ?? "map",
    theme: opts.theme || p.theme || "surprise",
    hold: Number(p.holdSeconds ?? 2),
    sound: p.sound ?? true,
  };
}

/** Lock input and start a clean. Resolves once the engine is running (the clean itself runs on its own). */
export async function startClean(opts: CleanOptions = {}): Promise<void> {
  if (runningPid()) {
    await showHUD("Already cleaning");
    return;
  }
  const o = resolveOptions(opts);
  const bin = await ensureEngine();

  try {
    await run(bin, ["--check"], { timeout: 10_000 });
  } catch {
    throw new EngineError("Raycast needs Accessibility access to lock the keyboard and trackpad.", "accessibility");
  }

  const args = ["--seconds", String(o.seconds), "--hold", String(o.hold), "--lock", o.lock, "--overlay", o.overlay];
  args.push("--theme", o.theme, "--log", historyFile, "--pidfile", pidFile);
  if (o.sound) args.push("--sound");
  const pb = bestSweep(readHistory());
  if (pb) args.push("--pb", String(pb));

  await closeMainWindow({ clearRootSearch: true });
  const child = spawn(bin, args, { detached: true, stdio: "ignore" });
  const early = await new Promise<number | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), 700);
    child.once("exit", (code) => {
      clearTimeout(timer);
      resolve(code ?? 1);
    });
    child.once("error", () => {
      clearTimeout(timer);
      resolve(1);
    });
  });
  child.unref();
  if (early === 3) throw new EngineError("Wipedown is already running.", "start");
  if (early !== null) throw new EngineError(`The engine stopped right away (exit ${early}).`, "start");
}

/** Run startClean and turn failures into a helpful toast. */
export async function startCleanWithFeedback(opts: CleanOptions = {}): Promise<void> {
  try {
    await startClean(opts);
  } catch (e) {
    const err = e instanceof EngineError ? e : new EngineError(String(e), "start");
    if (err.kind === "accessibility") {
      await showToast({
        style: Toast.Style.Failure,
        title: "Accessibility access needed",
        message: "System Settings → Privacy & Security → Accessibility → turn on Raycast",
        primaryAction: { title: "Open Accessibility Settings", onAction: () => open(ACCESSIBILITY_URL) },
      });
    } else if (err.kind === "no-compiler") {
      await showToast({
        style: Toast.Style.Failure,
        title: "Command Line Tools needed",
        message: "Run `xcode-select --install` once, then try again",
        primaryAction: {
          title: "Copy Install Command",
          onAction: async () => {
            const { Clipboard } = await import("@raycast/api");
            await Clipboard.copy("xcode-select --install");
          },
        },
      });
    } else {
      await showToast({ style: Toast.Style.Failure, title: "Couldn't start Wipedown", message: err.message });
    }
  }
}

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

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : 120;
}

/** The live theme browser: full screen, ← → to flip worlds, type to try, Esc to close. Locks nothing. */
export async function browseThemes(theme?: string): Promise<void> {
  try {
    const bin = await ensureEngine();
    const start = theme && theme !== "surprise" ? theme : "greenhouse";
    const { sound } = resolveOptions({});
    const args = ["--browse", "--seconds", "600", "--theme", start, "--pidfile", pidFile];
    if (sound) args.push("--sound");
    await closeMainWindow({ clearRootSearch: true });
    const child = spawn(bin, args, { detached: true, stdio: "ignore" });
    const early = await new Promise<number | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), 700);
      child.once("exit", (code) => {
        clearTimeout(timer);
        resolve(code ?? 1);
      });
    });
    child.unref();
    if (early === 3) await showHUD("Wipedown is already running");
    else if (early !== null) throw new EngineError(`The browser stopped right away (exit ${early}).`, "start");
  } catch (e) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Couldn't open the theme browser",
      message: String((e as Error).message ?? e),
    });
  }
}
