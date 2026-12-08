import { environment } from "@raycast/api";
import { spawn } from "node:child_process";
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

export function readConfig(): MetronomeConfig {
  try {
    return sanitizeConfig(JSON.parse(readFileSync(file(CONFIG), "utf8")));
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

/** Atomic write: the engine never reads a half-written file. */
export function writeConfig(config: MetronomeConfig) {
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

export function enginePid(): number | null {
  try {
    const pid = Number(readFileSync(file(PID), "utf8"));
    if (!pid) return null;
    process.kill(pid, 0);
    return pid;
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

/** Starts the detached engine unless it already runs, so it keeps playing after Raycast closes. */
export function ensureEngine() {
  if (enginePid()) return;
  const script = join(environment.assetsPath, "metronome-engine.cjs");
  if (!existsSync(script)) throw new Error("Metronome engine not found.");
  const node = [process.execPath, "/opt/homebrew/bin/node", "/usr/local/bin/node"].find((p) => p && existsSync(p));
  if (!node) throw new Error("Node.js not found to start the metronome.");
  const child = spawn(node, [script, dir(), findSox()], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
}

/** Stop: the engine follows the config file, and is terminated if it no longer responds. */
export function stopEngine() {
  const pid = enginePid();
  if (!pid) return;
  setTimeout(() => {
    if (enginePid() === pid) {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        // already stopped
      }
    }
  }, 800);
}
