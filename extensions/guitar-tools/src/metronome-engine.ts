import { environment } from "@raycast/api";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { findSox } from "./sox";
import { DEFAULT_CONFIG, sanitizeConfig, type EngineStatus, type MetronomeConfig } from "./metronome-model";

const dir = () => environment.supportPath;
const file = (name: string) => join(dir(), name);
const CONFIG = "metronome-config.json";
const STATUS = "metronome-status.json";
const PID = "metronome.pid";
const LOG = "metronome-engine.log";
const ENGINE_SCRIPT = "metronome-engine.cjs";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function readConfig(): MetronomeConfig {
  try {
    return sanitizeConfig(JSON.parse(readFileSync(file(CONFIG), "utf8")));
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

/** Atomic write: the engine never reads a half-written file. */
export function writeConfig(config: MetronomeConfig): void {
  mkdirSync(dir(), { recursive: true });
  const tmp = file(`${CONFIG}.tmp`);
  writeFileSync(tmp, JSON.stringify(config));
  renameSync(tmp, file(CONFIG));
}

export function readStatus(): EngineStatus | null {
  try {
    return JSON.parse(readFileSync(file(STATUS), "utf8")) as EngineStatus;
  } catch {
    return null;
  }
}

/** True only if `pid` is alive and is this extension's engine, not a process that reused the number. */
function isEngineProcess(pid: number): boolean {
  try {
    const command = execFileSync("/bin/ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" });
    return command.includes(join(environment.assetsPath, ENGINE_SCRIPT));
  } catch {
    return false; // ps exits with an error when the process does not exist
  }
}

export function enginePid(): number | null {
  try {
    const pid = Number(readFileSync(file(PID), "utf8"));
    return pid && isEngineProcess(pid) ? pid : null;
  } catch {
    return null;
  }
}

export function lastEngineError(): string | null {
  try {
    const lines = readFileSync(file(LOG), "utf8").trim().split("\n");
    return lines[lines.length - 1]?.replace(/^\S+\s/, "") || null;
  } catch {
    return null;
  }
}

let pendingStop: ReturnType<typeof setTimeout> | undefined;

/**
 * Starts the detached engine unless one is already playing, so it keeps playing after Raycast closes.
 * Call it after `playing: true` is saved. An engine that read `playing: false` just before removes its
 * PID file as soon as it starts shutting down, so waiting a few of its 10 ms cycles tells a playing
 * engine apart from one that is exiting.
 */
export async function ensureEngine(): Promise<void> {
  clearTimeout(pendingStop);
  pendingStop = undefined;
  for (let waited = 0; enginePid() && waited < 150; waited += 30) await sleep(30);
  if (enginePid()) return;
  const script = join(environment.assetsPath, ENGINE_SCRIPT);
  if (!existsSync(script)) throw new Error("Metronome engine not found.");
  const node = [process.execPath, "/opt/homebrew/bin/node", "/usr/local/bin/node"].find((p) => p && existsSync(p));
  if (!node) throw new Error("Node.js not found to start the metronome.");
  const child = spawn(node, [script, dir(), findSox()], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
}

/**
 * Call it after `playing: false` is saved. The engine follows the config file and is terminated only
 * if it still runs 800 ms later, playback was not resumed, and the PID still belongs to the engine.
 */
export function stopEngine(): void {
  const pid = enginePid();
  if (!pid) return;
  clearTimeout(pendingStop);
  pendingStop = setTimeout(() => {
    pendingStop = undefined;
    if (readConfig().playing || enginePid() !== pid) return;
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // already stopped
    }
  }, 800);
}
