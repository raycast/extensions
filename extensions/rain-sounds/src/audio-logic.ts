import { environment, getPreferenceValues, launchCommand, LaunchType } from "@raycast/api";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { allSounds, findSound, Sound } from "./sounds";

export type PlayerState = {
  volume: number;
  playingId?: string;
  pid?: number;
};

const stateFile = path.join(environment.supportPath, "player.json");
const lockFile = path.join(environment.supportPath, "player.lock");
const LOCK_STALE_MS = 2_000;
const LOCK_TIMEOUT_MS = 5_000;

export const VOLUMES = [0.1, 0.25, 0.5, 0.75, 1];
export const DEFAULT_VOLUME = 0.5;

const MIN_VOLUME = 0.05;
const VOLUME_STEP = 0.05;
const sleepCell = new Int32Array(new SharedArrayBuffer(4));

const knownAudioFiles = Array.from(new Set(allSounds.flatMap((s) => [s.baseFile, ...(s.effects ?? [])])));

export function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return DEFAULT_VOLUME;
  return Math.min(1, Math.max(MIN_VOLUME, Math.round(volume * 100) / 100));
}

export function percent(volume: number): string {
  return `${Math.round(volume * 100)}%`;
}

export function defaultVolume(): number {
  const prefs = getPreferenceValues<Preferences>();
  const parsed = Number(prefs.defaultVolume);
  return Number.isFinite(parsed) && parsed > 0 ? clampVolume(parsed / 100) : DEFAULT_VOLUME;
}

export function accentLayersEnabled(): boolean {
  const prefs = getPreferenceValues<Preferences>();
  return prefs.enableAccentLayers !== false;
}

export function stepVolume(current: number, direction: 1 | -1, step = VOLUME_STEP): number {
  if (direction === 1) {
    return current >= 1 ? 1 : Math.min(1, Math.round((current + step) * 100) / 100);
  }
  return current <= MIN_VOLUME ? MIN_VOLUME : Math.max(MIN_VOLUME, Math.round((current - step) * 100) / 100);
}

export const VOLUME_STEP_DELTA = VOLUME_STEP;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function soundMarker(id: string): string {
  return `rainsounds:${id}:`;
}

type ProcEntry = { pid: number; pgid: number; stat: string; command: string };

function listAllProcesses(): ProcEntry[] {
  try {
    const out = execFileSync("/bin/ps", ["-ww", "-eo", "pid=,pgid=,stat=,command="], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const entries: ProcEntry[] = [];
    for (const line of out.split("\n")) {
      const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
      if (!match) continue;
      const pid = Number(match[1]);
      const pgid = Number(match[2]);
      const stat = match[3];
      const command = match[4];
      if (!stat.includes("Z") && Number.isInteger(pid) && pid > 0) {
        entries.push({ pid, pgid, stat, command });
      }
    }
    return entries;
  } catch {
    return [];
  }
}

function isExtensionAudioProcess(entry: ProcEntry): boolean {
  if (entry.pid === process.pid) return false;
  const cmd = entry.command;
  // Ignore unrelated tools like grep/node; only target shells or afplay.
  const isWrapper = cmd.startsWith("/bin/bash ") || cmd.startsWith("/bin/sh ");
  const isAfplay = cmd.startsWith("/usr/bin/afplay ") || cmd.startsWith("afplay ");
  if (isWrapper && (cmd.includes("rainsounds:") || cmd.includes("ambiance-sound:"))) return true;
  if (isAfplay) {
    if (cmd.includes(environment.assetsPath)) return true;
    if (cmd.includes("/rain-sounds/assets/") || cmd.includes("/ambiance/assets/")) return true;
    for (const file of knownAudioFiles) {
      if (cmd.includes(`/${file}`)) return true;
    }
  }
  return false;
}

function findExtensionAudioProcesses(): ProcEntry[] {
  return listAllProcesses().filter(isExtensionAudioProcess);
}

function processIsLiveWithMarker(pid: number, marker: string): boolean {
  try {
    const out = execFileSync("/bin/ps", ["-ww", "-o", "stat=,command=", "-p", String(pid)], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const match = /^(\S+)\s+(.*)$/.exec(out);
    if (!match) return false;
    const [, stat, command] = match;
    return !stat.includes("Z") && command.includes(marker);
  } catch {
    return false;
  }
}

function groupHasLiveProcess(pid: number): boolean {
  try {
    const out = execFileSync("/bin/ps", ["-o", "stat=", "-g", String(pid)], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return out
      .split("\n")
      .map((line) => line.trim())
      .some((stat) => stat.length > 0 && !stat.includes("Z"));
  } catch {
    return false;
  }
}

function stopProcessGroup(pid: number) {
  for (const target of [-pid, pid]) {
    try {
      process.kill(target, "SIGTERM");
    } catch {
      // Process already exited.
    }
  }
  for (let i = 0; i < 3; i++) {
    if (!groupHasLiveProcess(pid)) return;
    Atomics.wait(sleepCell, 0, 0, 40);
  }
  for (const target of [-pid, pid]) {
    try {
      process.kill(target, "SIGKILL");
    } catch {
      // Process already exited.
    }
  }
}

// Finds and terminates every process started by this extension, even if player.json lost track of a PID.
function stopAllExtensionProcesses(knownPid?: number): boolean {
  const targets = new Set<number>();
  if (knownPid) targets.add(knownPid);

  const procs = findExtensionAudioProcesses();
  for (const proc of procs) {
    if (proc.pgid > 0 && proc.pgid !== process.pid) targets.add(proc.pgid);
    targets.add(proc.pid);
  }

  if (targets.size === 0) return false;

  for (const pid of targets) {
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      // Ignore missing process group.
    }
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // Ignore missing process.
    }
  }

  for (let i = 0; i < 4; i++) {
    if (findExtensionAudioProcesses().length === 0) return true;
    Atomics.wait(sleepCell, 0, 0, 40);
  }

  for (const proc of findExtensionAudioProcesses()) {
    try {
      process.kill(-proc.pgid, "SIGKILL");
    } catch {
      // Ignore missing group.
    }
    try {
      process.kill(proc.pid, "SIGKILL");
    } catch {
      // Ignore missing process.
    }
  }

  return procs.length > 0 || Boolean(knownPid);
}

function readStateFromDisk(): PlayerState {
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    if (!isObject(raw)) return { volume: defaultVolume() };
    const volume = typeof raw.volume === "number" ? clampVolume(raw.volume) : defaultVolume();
    const playingId = typeof raw.playingId === "string" && findSound(raw.playingId) ? raw.playingId : undefined;
    const pid =
      playingId && typeof raw.pid === "number" && Number.isInteger(raw.pid) && raw.pid > 0 ? raw.pid : undefined;
    return { volume, playingId: pid ? playingId : undefined, pid };
  } catch {
    return { volume: defaultVolume() };
  }
}

function writeStateToDisk(state: PlayerState) {
  const temp = `${stateFile}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(state));
  fs.renameSync(temp, stateFile);
}

function withStateLock<T>(fn: () => T): T {
  fs.mkdirSync(environment.supportPath, { recursive: true });
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  for (;;) {
    try {
      fs.mkdirSync(lockFile);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        if (Date.now() - fs.statSync(lockFile).mtimeMs > LOCK_STALE_MS) {
          fs.rmSync(lockFile, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() > deadline) throw new Error("Rain Sounds is busy. Try again.");
      Atomics.wait(sleepCell, 0, 0, 20);
    }
  }
  try {
    return fn();
  } finally {
    fs.rmSync(lockFile, { recursive: true, force: true });
  }
}

function clearDeadPlayback(state: PlayerState): boolean {
  if (!state.playingId || !state.pid) {
    if (state.playingId || state.pid) {
      delete state.playingId;
      delete state.pid;
      return true;
    }
    return false;
  }
  const alive = processIsLiveWithMarker(state.pid, soundMarker(state.playingId)) && groupHasLiveProcess(state.pid);
  if (!alive) {
    delete state.playingId;
    delete state.pid;
    return true;
  }
  return false;
}

export function getState(): PlayerState {
  return withStateLock(() => {
    const state = readStateFromDisk();
    if (clearDeadPlayback(state)) writeStateToDisk(state);
    return state;
  });
}

export function refreshMenuBar() {
  launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(() => undefined);
}

const SIMPLE_LOOP_SCRIPT = `
trap 'trap - EXIT INT TERM; kill 0 2>/dev/null || true' EXIT INT TERM
ROOT_PID=$$
VOL="$1"
FILE="$2"
(
  MISSES=0
  while kill -0 "$ROOT_PID" 2>/dev/null; do
    if /usr/bin/pgrep -x "Raycast" >/dev/null 2>&1 || /usr/bin/pgrep -x "Raycast Beta" >/dev/null 2>&1 || /bin/ps -axo comm= 2>/dev/null | /usr/bin/grep -qE 'Raycast( Beta)?\\.app/Contents/MacOS/Raycast$'; then
      MISSES=0
    else
      MISSES=$((MISSES + 1))
      if [ "$MISSES" -ge 2 ]; then
        kill -TERM "$ROOT_PID" 2>/dev/null
        kill -TERM 0 2>/dev/null
        exit 0
      fi
    fi
    sleep 3
  done
) &
while :; do
  /usr/bin/afplay -v "$VOL" "$FILE" || exit 1
done
`;

const LAYERED_LOOP_SCRIPT = `
trap 'trap - EXIT INT TERM; kill 0 2>/dev/null || true' EXIT INT TERM
ROOT_PID=$$
BASE_VOL="$1"
EFFECT_VOL="$2"
BASE_FILE="$3"
shift 4
EFFECTS=("$@")

(
  MISSES=0
  while kill -0 "$ROOT_PID" 2>/dev/null; do
    if /usr/bin/pgrep -x "Raycast" >/dev/null 2>&1 || /usr/bin/pgrep -x "Raycast Beta" >/dev/null 2>&1 || /bin/ps -axo comm= 2>/dev/null | /usr/bin/grep -qE 'Raycast( Beta)?\\.app/Contents/MacOS/Raycast$'; then
      MISSES=0
    else
      MISSES=$((MISSES + 1))
      if [ "$MISSES" -ge 2 ]; then
        kill -TERM "$ROOT_PID" 2>/dev/null
        kill -TERM 0 2>/dev/null
        exit 0
      fi
    fi
    sleep 3
  done
) &

(
  while :; do
    /usr/bin/afplay -v "$BASE_VOL" "$BASE_FILE" || exit 1
  done
) &

if [ "\${#EFFECTS[@]}" -gt 0 ]; then
  while :; do
    sleep $((RANDOM % 18 + 10))
    RAND_INDEX=$((RANDOM % \${#EFFECTS[@]}))
    EFFECT="\${EFFECTS[$RAND_INDEX]}"
    /usr/bin/afplay -v "$EFFECT_VOL" "$EFFECT" &
  done
else
  wait
fi
`;

function spawnSoundLoop(sound: Sound, volume: number): number {
  const marker = `${soundMarker(sound.id)}${Date.now()}`;
  const baseFile = path.join(environment.assetsPath, sound.baseFile);
  const baseVol = Math.max(0.01, Math.round(volume * 1000) / 1000);

  if (sound.effects && sound.effects.length > 0 && accentLayersEnabled()) {
    const ratio = sound.effectVolumeRatio ?? 0.62;
    const effectVol = Math.max(0.01, Math.round(baseVol * ratio * 1000) / 1000);
    const effectPaths = sound.effects.map((f) => path.join(environment.assetsPath, f));
    const child = spawn(
      "/bin/bash",
      ["-c", LAYERED_LOOP_SCRIPT, "bash", String(baseVol), String(effectVol), baseFile, marker, ...effectPaths],
      { detached: true, stdio: "ignore" },
    );
    child.unref();
    if (!child.pid) throw new Error(`Could not start ${sound.label}`);
    return child.pid;
  }

  const child = spawn("/bin/sh", ["-c", SIMPLE_LOOP_SCRIPT, "sh", String(baseVol), baseFile, marker], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
  if (!child.pid) throw new Error(`Could not start ${sound.label}`);
  return child.pid;
}

export async function play(id: string) {
  const sound = findSound(id);
  if (!sound) throw new Error(`Unknown sound: ${id}`);

  withStateLock(() => {
    const state = readStateFromDisk();
    stopAllExtensionProcesses(state.pid);
    state.playingId = sound.id;
    state.pid = spawnSoundLoop(sound, state.volume);
    writeStateToDisk(state);
  });
  refreshMenuBar();
}

export function stopSound(): boolean {
  const stopped = withStateLock(() => {
    const state = readStateFromDisk();
    const hadState = Boolean(state.playingId || state.pid);
    const killed = stopAllExtensionProcesses(state.pid);
    delete state.playingId;
    delete state.pid;
    writeStateToDisk(state);
    return killed || hadState;
  });
  refreshMenuBar();
  return stopped;
}

export async function toggleSound(id: string): Promise<"started" | "stopped"> {
  const state = getState();
  if (state.playingId === id && state.pid) {
    stopSound();
    return "stopped";
  }
  await play(id);
  return "started";
}

export async function setVolume(volume: number) {
  const clamped = clampVolume(volume);
  withStateLock(() => {
    const state = readStateFromDisk();
    clearDeadPlayback(state);
    state.volume = clamped;
    if (state.playingId && state.pid) {
      const sound = findSound(state.playingId);
      if (sound) {
        stopProcessGroup(state.pid);
        state.pid = spawnSoundLoop(sound, clamped);
      }
    }
    writeStateToDisk(state);
  });
  refreshMenuBar();
}

export async function adjustVolume(delta: number): Promise<{ volume: number; changed: boolean }> {
  let result = { volume: DEFAULT_VOLUME, changed: false };
  withStateLock(() => {
    const state = readStateFromDisk();
    clearDeadPlayback(state);
    const next = clampVolume(state.volume + delta);
    if (next === state.volume) {
      result = { volume: state.volume, changed: false };
      return;
    }
    state.volume = next;
    if (state.playingId && state.pid) {
      const sound = findSound(state.playingId);
      if (sound) {
        stopProcessGroup(state.pid);
        state.pid = spawnSoundLoop(sound, next);
      }
    }
    writeStateToDisk(state);
    result = { volume: next, changed: true };
  });
  if (result.changed) refreshMenuBar();
  return result;
}
