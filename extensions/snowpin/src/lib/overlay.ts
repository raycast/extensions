import { environment } from "@raycast/api";
import { execFile, spawn } from "child_process";
import fs from "fs";
import path from "path";

export type Settings = {
  enabled: boolean;
  snow: boolean;
  style: string;
  intensity: string;
  speed: string;
  size: string;
  pile: boolean;
  vignette: boolean;
  lights: boolean;
  pattern: string;
  santa: boolean;
  santaFreq: string;
  newYear: boolean;
  snowmen: { x: number; v: number }[];
};

export const DEFAULTS: Settings = {
  enabled: true,
  snow: true,
  style: "classic",
  intensity: "normal",
  speed: "normal",
  size: "normal",
  pile: true,
  vignette: false,
  lights: true,
  pattern: "classic",
  santa: true,
  santaFreq: "normal",
  newYear: true,
  snowmen: [],
};

export const STYLES = [
  ["classic", "Classic"],
  ["fluffy", "Fluffy"],
  ["crystal", "Crystal star"],
  ["golden", "Golden"],
  ["blizzard", "Blizzard"],
  ["rainbow", "Rainbow sparkle"],
];
export const PATTERNS = [
  ["classic", "Classic"],
  ["warm", "Warm white"],
  ["chasing", "Chasing"],
  ["rainbow", "Rainbow"],
  ["candy", "Candy cane"],
  ["icy", "Icy"],
  ["firelight", "Firelight"],
  ["golden", "Golden"],
  ["party", "Party flash"],
  ["starry", "Starry twinkle"],
];

const dir = environment.supportPath;
const settingsFile = path.join(dir, "settings.json");
const bin = path.join(dir, "snowpin-overlay");

export function readSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile, "utf8")) };
  } catch {
    return { ...DEFAULTS };
  }
}

function writeSettings(s: Settings) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(settingsFile + ".tmp", JSON.stringify(s, null, 2));
  fs.renameSync(settingsFile + ".tmp", settingsFile); // atomic, the overlay may read at any time
}

// Assets lose the executable bit when Raycast installs them, so run a copy from the support folder.
function ensureBinary() {
  const src = path.join(environment.assetsPath, "snowpin-overlay");
  fs.mkdirSync(dir, { recursive: true });
  const stale =
    !fs.existsSync(bin) ||
    fs.statSync(bin).size !== fs.statSync(src).size ||
    fs.statSync(bin).mtimeMs < fs.statSync(src).mtimeMs;
  if (stale) {
    // Copy then rename: overwriting a signed binary in place makes macOS kill every new launch of it.
    fs.copyFileSync(src, bin + ".new");
    fs.chmodSync(bin + ".new", 0o755);
    fs.renameSync(bin + ".new", bin);
  }
}

export function isRunning(): Promise<boolean> {
  return new Promise((resolve) => execFile("/usr/bin/pgrep", ["-x", "snowpin-overlay"], (err) => resolve(!err)));
}

export async function start() {
  ensureBinary();
  if (!fs.existsSync(settingsFile)) writeSettings(readSettings());
  spawn(bin, ["run", settingsFile, environment.assetsPath], { detached: true, stdio: "ignore" }).unref();
}

export function send(cmd: string): Promise<void> {
  ensureBinary();
  return new Promise((resolve) => execFile(bin, ["send", cmd], () => resolve()));
}

// Turning off must always work: ask nicely, then make sure.
async function stop() {
  await send("quit");
  await new Promise((r) => setTimeout(r, 400));
  if (await isRunning()) await new Promise((r) => execFile("/usr/bin/pkill", ["-x", "snowpin-overlay"], () => r(null)));
}

// Save a change and apply it live: start, reload or stop the overlay as needed.
// The patch can be a function of the settings on disk *now*: the menu's own copy may be stale after earlier clicks.
export async function update(patch: Partial<Settings> | ((cur: Settings) => Partial<Settings>)): Promise<Settings> {
  const cur = readSettings();
  const s = { ...cur, ...(typeof patch === "function" ? patch(cur) : patch) };
  writeSettings(s);
  const running = await isRunning();
  if (!s.enabled) {
    if (running) await stop();
  } else if (running) await send("reload");
  else await start();
  return s;
}

// For one-shot effects: make sure the overlay is up (turning Snowpin on if needed), then trigger.
export async function trigger(cmd: string) {
  if (!(await isRunning())) {
    await update({ enabled: true });
    await new Promise((r) => setTimeout(r, 900));
  }
  await send(cmd);
}

// New snowman: a different outfit from the last one, placed in the widest free gap on the Dock line.
export function addSnowman(cur: Settings): Partial<Settings> {
  const xs = [0.04, ...cur.snowmen.map((m) => m.x).sort((a, b) => a - b), 0.96];
  let x = 0.08 + Math.random() * 0.84;
  let gap = 0;
  for (let i = 1; i < xs.length; i++)
    if (xs[i] - xs[i - 1] > gap) {
      gap = xs[i] - xs[i - 1];
      x = (xs[i] + xs[i - 1]) / 2;
    }
  const last = cur.snowmen[cur.snowmen.length - 1]?.v ?? -1;
  const v = (last + 1 + Math.floor(Math.random() * 5)) % 6;
  return { enabled: true, snowmen: [...cur.snowmen, { x, v }] };
}
