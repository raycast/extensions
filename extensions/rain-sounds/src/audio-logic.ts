import { environment, getPreferenceValues, launchCommand, LaunchType } from "@raycast/api";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { BASE_URL, findSound, Sound } from "./sounds";

export type PlayerState = {
  volume: number;
  playingId?: string;
  pid?: number;
  generation?: number;
};

const stateFile = path.join(environment.supportPath, "player.json");
const lufsCacheFile = path.join(environment.supportPath, "loudness-lufs.json");
const lockDir = path.join(environment.supportPath, "player.lock");
const cacheDir = path.join(environment.supportPath, "sounds");
const LOCK_STALE_MS = 2_000;
const LOCK_TIMEOUT_MS = 5_000;

export const VOLUMES = [0.1, 0.25, 0.5, 0.75, 1];
export const DEFAULT_VOLUME = 0.5;

const MIN_VOLUME = 0.05;
const VOLUME_STEP = 0.05;

// Matches our whisper-gentle normalized built-in Rain & Fire base loops (-37.6 LUFS).
const TARGET_LUFS = -37.5;
const MIN_GAIN = 0.06;
const MAX_GAIN = 2.0;

// Measured raw LUFS fallback values for representative remote tracks if ffmpeg isn't available.
const FALLBACK_LUFS: Record<string, number> = {
  "rain-on-window": -16.5,
  "heavy-rain": -19.5,
  thunder: -21.3,
  cafe: -23.0,
  "brown-noise": -24.8,
  "light-rain": -30.3,
  waves: -31.9,
  campfire: -36.6,
};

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
    if (current >= 1) return 1;
    return Math.min(1, Math.round((current + step) * 100) / 100);
  }
  if (current <= MIN_VOLUME) return MIN_VOLUME;
  return Math.max(MIN_VOLUME, Math.round((current - step) * 100) / 100);
}

function requireSound(id: string): Sound {
  const sound = findSound(id);
  if (!sound) throw new Error(`Unknown sound: ${id}`);
  return sound;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asPid(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

function soundMarker(id: string): string {
  return `rainsounds:${id}:`;
}

function ownsProcess(pid: number, marker: string): boolean {
  try {
    const out = execFileSync("/bin/ps", ["-ww", "-o", "stat=,command=", "-p", String(pid)], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (!out) return false;
    const match = /^(\S+)\s+(.*)$/.exec(out);
    if (!match) return false;
    const [, stat, command] = match;
    // Ignore zombie/defunct processes so dead sounds never show as playing.
    if (stat.includes("Z")) return false;
    return command.includes(marker);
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

const sleepCell = new Int32Array(new SharedArrayBuffer(4));

function killGroup(pid: number) {
  for (const target of [-pid, pid]) {
    try {
      process.kill(target, "SIGTERM");
    } catch {
      continue;
    }
  }
  // Verify teardown quickly and fall back to SIGKILL so no orphan audio/wrapper remains.
  for (let i = 0; i < 3; i++) {
    if (!groupHasLiveProcess(pid)) return;
    Atomics.wait(sleepCell, 0, 0, 40);
  }
  for (const target of [-pid, pid]) {
    try {
      process.kill(target, "SIGKILL");
    } catch {
      continue;
    }
  }
}

function findFfmpeg(): string | undefined {
  const candidates = ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "ffmpeg"];
  for (const bin of candidates) {
    if (bin.startsWith("/") && fs.existsSync(bin)) return bin;
    if (!bin.startsWith("/")) {
      try {
        execFileSync("/usr/bin/which", [bin], { stdio: "ignore" });
        return bin;
      } catch {
        continue;
      }
    }
  }
  return undefined;
}

function readLufsCache(): Record<string, number> {
  try {
    const raw = JSON.parse(fs.readFileSync(lufsCacheFile, "utf8"));
    return isRecord(raw) ? (raw as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeLufsCache(cache: Record<string, number>) {
  try {
    fs.mkdirSync(environment.supportPath, { recursive: true });
    const tmp = `${lufsCacheFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cache));
    fs.renameSync(tmp, lufsCacheFile);
  } catch {
    // Non-fatal; playback continues with fallback gain.
  }
}

function gainFromLufs(lufs: number): number {
  const rawGain = 10 ** ((TARGET_LUFS - lufs) / 20);
  return Math.round(Math.min(MAX_GAIN, Math.max(MIN_GAIN, rawGain)) * 1000) / 1000;
}

function getSoundGain(sound: Sound, file: string): number {
  if (sound.kind === "local") return 1;

  const cache = readLufsCache();
  const cachedLufs = cache[sound.id];
  if (typeof cachedLufs === "number" && Number.isFinite(cachedLufs) && cachedLufs < -1 && cachedLufs > -70) {
    return gainFromLufs(cachedLufs);
  }

  const ffmpeg = findFfmpeg();
  if (ffmpeg && fs.existsSync(file)) {
    try {
      const output = execFileSync(
        "/bin/sh",
        ["-c", `"$1" -i "$2" -af ebur128=framelog=quiet -f null - 2>&1`, "sh", ffmpeg, file],
        { encoding: "utf8", timeout: 15_000 },
      );
      const matches = [...output.matchAll(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/g)];
      const last = matches[matches.length - 1];
      if (last) {
        const lufs = Number(last[1]);
        if (Number.isFinite(lufs) && lufs < -1 && lufs > -70) {
          cache[sound.id] = lufs;
          writeLufsCache(cache);
          return gainFromLufs(lufs);
        }
      }
    } catch {
      // Fall back to curated defaults if measurement fails.
    }
  }

  const fallback = FALLBACK_LUFS[sound.id];
  return fallback !== undefined ? gainFromLufs(fallback) : 1;
}

function parseState(raw: unknown): PlayerState {
  const fallback: PlayerState = { volume: defaultVolume() };
  if (!isRecord(raw)) return fallback;
  const volume = typeof raw.volume === "number" ? clampVolume(raw.volume) : defaultVolume();
  const playingId = typeof raw.playingId === "string" && findSound(raw.playingId) ? raw.playingId : undefined;
  const pid = playingId ? asPid(raw.pid) : undefined;
  const generation = typeof raw.generation === "number" ? raw.generation : 0;
  return { volume, playingId: pid ? playingId : undefined, pid, generation };
}

function readState(): PlayerState {
  try {
    return parseState(JSON.parse(fs.readFileSync(stateFile, "utf8")));
  } catch {
    return parseState(undefined);
  }
}

function writeState(state: PlayerState) {
  const tmp = `${stateFile}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, stateFile);
}

function isStaleLock(): boolean {
  try {
    return Date.now() - fs.statSync(lockDir).mtimeMs > LOCK_STALE_MS;
  } catch {
    return false;
  }
}

function withLock<T>(fn: () => T): T {
  fs.mkdirSync(environment.supportPath, { recursive: true });
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  for (;;) {
    try {
      fs.mkdirSync(lockDir);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (isStaleLock()) fs.rmSync(lockDir, { recursive: true, force: true });
      else if (Date.now() > deadline) throw new Error("Rain Sounds is busy. Try again.");
      else Atomics.wait(sleepCell, 0, 0, 20);
    }
  }
  try {
    return fn();
  } finally {
    fs.rmSync(lockDir, { recursive: true, force: true });
  }
}

function reconcile(state: PlayerState): boolean {
  if (!state.playingId || !state.pid) {
    if (state.playingId || state.pid) {
      delete state.playingId;
      delete state.pid;
      return true;
    }
    return false;
  }
  const marker = soundMarker(state.playingId);
  if (!ownsProcess(state.pid, marker) || !groupHasLiveProcess(state.pid)) {
    delete state.playingId;
    delete state.pid;
    return true;
  }
  return false;
}

export function getState(): PlayerState {
  return withLock(() => {
    const state = readState();
    if (reconcile(state)) writeState(state);
    return state;
  });
}

function updateState<T>(update: (state: PlayerState) => T, expectedGeneration?: number): T {
  return withLock(() => {
    const state = readState();
    const reconciled = reconcile(state);
    if (expectedGeneration !== undefined && expectedGeneration !== (state.generation ?? 0)) {
      if (reconciled) writeState(state);
      throw new Error("Playback was changed while loading sound");
    }
    const result = update(state);
    writeState(state);
    return result;
  });
}

export function refreshMenuBar() {
  launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(() => undefined);
}

function remoteLocalFile(sound: Extract<Sound, { kind: "remote" }>): string {
  return path.join(cacheDir, sound.path.replace(/^\/sounds\//, ""));
}

export function localFilePath(sound: Sound): string {
  if (sound.kind === "local") {
    return path.join(environment.assetsPath, sound.baseFile);
  }
  return remoteLocalFile(sound);
}

export function isCached(sound: Sound): boolean {
  return fs.existsSync(localFilePath(sound));
}

export async function ensureDownloaded(sound: Sound): Promise<string> {
  if (sound.kind === "local") {
    return path.join(environment.assetsPath, sound.baseFile);
  }
  const file = remoteLocalFile(sound);
  if (!fs.existsSync(file)) {
    const res = await fetch(BASE_URL + sound.path);
    if (!res.ok) throw new Error(`Failed to download ${sound.label} (${res.status})`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.part`;
    fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
    fs.renameSync(tmp, file);
  }
  getSoundGain(sound, file);
  return file;
}

const SIMPLE_LOOP_SCRIPT = `
trap 'trap - EXIT INT TERM; kill 0 2>/dev/null || true' EXIT INT TERM
VOL="$1"
FILE="$2"
while :; do
  /usr/bin/afplay -v "$VOL" "$FILE" || exit 1
done
`;

const LAYERED_LOOP_SCRIPT = `
trap 'trap - EXIT INT TERM; kill 0 2>/dev/null || true' EXIT INT TERM
BASE_VOL="$1"
EFFECT_VOL="$2"
BASE_FILE="$3"
shift 4
EFFECTS=("$@")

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

function spawnSoundProcess(sound: Sound, file: string, volume: number) {
  const marker = `${soundMarker(sound.id)}${Date.now()}`;
  const gain = getSoundGain(sound, file);
  const baseVol = Math.max(0.01, Math.round(volume * gain * 1000) / 1000);

  if (sound.kind === "local" && sound.effects && sound.effects.length > 0 && accentLayersEnabled()) {
    const ratio = sound.effectVolumeRatio ?? 0.62;
    const effectVol = Math.max(0.01, Math.round(baseVol * ratio * 1000) / 1000);
    const effectPaths = sound.effects.map((f) => path.join(environment.assetsPath, f));
    return spawn(
      "/bin/bash",
      ["-c", LAYERED_LOOP_SCRIPT, "bash", String(baseVol), String(effectVol), file, marker, ...effectPaths],
      { detached: true, stdio: "ignore" },
    );
  }

  return spawn("/bin/sh", ["-c", SIMPLE_LOOP_SCRIPT, "sh", String(baseVol), file, marker], {
    detached: true,
    stdio: "ignore",
  });
}

function stopCurrent(state: PlayerState) {
  if (state.pid) {
    killGroup(state.pid);
    delete state.pid;
  }
  delete state.playingId;
}

export async function play(id: string) {
  const sound = requireSound(id);
  const before = getState();
  const file = await ensureDownloaded(sound);
  updateState((state) => {
    stopCurrent(state);
    state.generation = (state.generation ?? 0) + 1;
    const child = spawnSoundProcess(sound, file, state.volume);
    child.unref();
    if (!child.pid) throw new Error(`Could not start ${sound.label}`);
    state.playingId = id;
    state.pid = child.pid;
  }, before.generation ?? 0);
  refreshMenuBar();
}

export function stopSound(): boolean {
  const hadSound = updateState((state) => {
    const playing = !!state.playingId;
    stopCurrent(state);
    state.generation = (state.generation ?? 0) + 1;
    return playing;
  });
  refreshMenuBar();
  return hadSound;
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
  const current = getState();
  if (current.playingId && current.pid) {
    const sound = requireSound(current.playingId);
    const file = await ensureDownloaded(sound);
    updateState((state) => {
      state.volume = clamped;
      if (state.playingId === sound.id) {
        if (state.pid) killGroup(state.pid);
        const child = spawnSoundProcess(sound, file, clamped);
        child.unref();
        if (!child.pid) throw new Error(`Could not restart ${sound.label}`);
        state.pid = child.pid;
      }
    });
  } else {
    updateState((state) => {
      state.volume = clamped;
    });
  }
  refreshMenuBar();
}

export async function adjustVolume(delta: number): Promise<{ volume: number; changed: boolean }> {
  const current = getState().volume;
  const next = clampVolume(current + delta);
  if (next === current) return { volume: current, changed: false };
  await setVolume(next);
  return { volume: next, changed: true };
}
