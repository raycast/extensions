import { environment, getPreferenceValues, launchCommand, LaunchType } from "@raycast/api";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BUILT_IN } from "./styles-data";

export type Wave = "sine" | "triangle" | "sawtooth" | "square";
export type NoiseColor = "white" | "pink" | "brown" | "mix";

export type Style = {
  id: string;
  label: string;
  group: string;
  desc: string;
  root: number;
  scale: string;
  prog: string;
  chord: number;
  cutoff: number;
  pad: number;
  wave: string;
  ping: number;
  pingOct: number;
  pluck: number;
  bell: number;
  bass: number;
  noise: number;
  noiseCut: number;
  drum: number;
  wet: number;
  delay: number;
  fb: number;
  beat: number;
  ncol: string;
  url?: string;
};

export type CustomRecord = { id: string; label: string } & Partial<Record<string, string | number>>;

export type State = {
  playing: boolean;
  style: string;
  volume: number;
  custom: CustomRecord[];
  favs: string[];
  crew: number;
  chime: { n: number; k: number };
  changed: number;
};

export type Link = { host: string; path: string; href: string; t: "sc" | "au"; src: string };

export const GROUPS = ["Primordial", "Kindle", "Amnion", "Bloom"];
export const DEFAULT_STYLE = BUILT_IN.find((s) => s.id === "deep-drift") as Style;
export const NOISE: Record<NoiseColor, { name: string; color: string }> = {
  white: { name: "White", color: "#d4d4d8" },
  pink: { name: "Pink", color: "#f472b6" },
  brown: { name: "Brown", color: "#a16207" },
  mix: { name: "Brown-white", color: "#c2a26b" },
};
export const QUALITY = ["light", "balanced", "rich"];

const WAVES = ["sine", "triangle", "sawtooth", "square"];
const KEYS = Object.keys(DEFAULT_STYLE) as (keyof Style)[];
const dir = environment.supportPath;
const stateFile = join(dir, "state.json");
const playerFile = join(dir, "player.json");
const pidFile = join(dir, "host.pid");
const statusFile = join(dir, "status.json");

const DEFAULTS: State = {
  playing: false,
  style: "deep-drift",
  volume: 30,
  custom: [],
  favs: [],
  crew: 0,
  chime: { n: 0, k: 0 },
  changed: 0,
};

const ints = (s: unknown) =>
  String(s == null ? "" : s)
    .split(" ")
    .filter((x) => x !== "")
    .map(Number)
    .filter((n) => isFinite(n));

export const numv = (v: unknown) => {
  const n = Number(v);
  return isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 30;
};

export function customStyles(list: unknown): Style[] {
  return (Array.isArray(list) ? list : [])
    .filter((r) => r && r.id && r.label)
    .map((r: CustomRecord) => {
      const b: Record<string, string | number> = { ...DEFAULT_STYLE, desc: "Your own style." };
      KEYS.forEach((k) => {
        const v = r[k];
        if (v === undefined || v === null || v === "") return;
        if (typeof DEFAULT_STYLE[k] === "number") {
          const n = Number(v);
          if (isFinite(n)) b[k] = n;
        } else b[k] = String(v);
      });
      const s = b as unknown as Style;
      s.group = "Yours";
      s.url = r.url ? String(r.url) : "";
      if (!ints(s.scale).length) s.scale = DEFAULT_STYLE.scale;
      if (!ints(s.prog).length) s.prog = DEFAULT_STYLE.prog;
      if (WAVES.indexOf(s.wave) < 0) s.wave = DEFAULT_STYLE.wave;
      s.chord = Math.max(3, s.chord);
      s.beat = Math.max(0.25, s.beat);
      s.root = Math.min(64, Math.max(30, s.root));
      s.pingOct = Math.min(3, Math.max(1, s.pingOct));
      s.delay = Math.min(3.5, Math.max(0.05, s.delay));
      s.fb = Math.min(0.8, Math.max(0, s.fb));
      return s;
    });
}

export function parseLink(u: unknown): Link | null {
  const s = String(u || "").trim();
  const m = s.match(/^(https?):[/][/]([^/?#:]+)(:[0-9]+)?([^?#]*)([?][^#]*)?/i);
  if (!m) return null;
  const host = m[2].toLowerCase();
  const h = host.replace(/^(www|m|music)[.]/, "");
  const loc = h === "localhost" || h === "127.0.0.1";
  const path = m[4] || "/";
  if (!(m[1].toLowerCase() === "https" || loc)) return null;
  if (h === "youtu.be" || h === "youtube.com") return null;
  if (h === "soundcloud.com" || h === "on.soundcloud.com")
    return {
      host,
      path,
      href: s,
      t: "sc",
      src: "https://w.soundcloud.com/player/?url=" + encodeURIComponent(s) + "&auto_play=true&visual=false",
    };
  return { host, path, href: s, t: "au", src: s };
}

const hz = (k: number) => (k >= 1000 ? Math.round(k / 100) / 10 + " kHz" : Math.round(k) + " Hz");

export function noiseOf(s: Style): { color: NoiseColor; top: string } | null {
  if (s.url || !(s.noise > 0)) return null;
  const color = (s.ncol in NOISE ? s.ncol : "mix") as NoiseColor;
  return { color, top: hz(s.noiseCut) };
}

export function readState(): State {
  let raw: Partial<State> = {};
  try {
    raw = JSON.parse(readFileSync(stateFile, "utf8")) || {};
  } catch {
    raw = {};
  }
  const chime = raw.chime && typeof raw.chime.n === "number" ? raw.chime : DEFAULTS.chime;
  return {
    playing: !!raw.playing,
    style: typeof raw.style === "string" && raw.style ? raw.style : DEFAULTS.style,
    volume: numv(raw.volume),
    custom: Array.isArray(raw.custom) ? raw.custom.filter((r) => r && r.id && r.label) : [],
    favs: Array.isArray(raw.favs) ? raw.favs.filter((x) => typeof x === "string") : [],
    crew: raw.crew ? 1 : 0,
    chime: { n: chime.n, k: chime.k ? 1 : 0 },
    changed: Number(raw.changed) || 0,
  };
}

export const allStyles = (state: State) => BUILT_IN.concat(customStyles(state.custom));

export const currentStyle = (state: State) => allStyles(state).find((s) => s.id === state.style) || DEFAULT_STYLE;

export const linkOf = (s: Style) => (s.url ? parseLink(s.url) : null);

function put(file: string, text: string) {
  mkdirSync(dir, { recursive: true });
  const tmp = file + "." + process.pid + ".tmp";
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}

export function hostAlive() {
  try {
    const pid = Number(readFileSync(pidFile, "utf8").trim());
    if (!pid) return false;
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function startHost() {
  if (hostAlive()) return;
  const child = spawn(
    "/usr/bin/osascript",
    ["-l", "JavaScript", join(environment.assetsPath, "host.js"), dir, join(environment.assetsPath, "player.html")],
    { detached: true, stdio: "ignore" },
  );
  if (child.pid) put(pidFile, String(child.pid));
  child.unref();
}

export function sync(state: State) {
  const prefs = getPreferenceValues<Preferences>();
  const style = currentStyle(state);
  const text = JSON.stringify({
    playing: state.playing,
    style,
    volume: state.volume,
    quality: QUALITY.indexOf(prefs.quality) >= 0 ? prefs.quality : "balanced",
    link: linkOf(style),
    pauseAway: prefs.pauseAway !== false,
    follow: prefs.followAgents !== false,
    chimes: prefs.chimes !== false,
    crew: state.crew,
    chime: state.chime,
  });
  let old = "";
  try {
    old = readFileSync(playerFile, "utf8");
  } catch {
    old = "";
  }
  if (old !== text) put(playerFile, text);
  if (state.playing) startHost();
}

export function writeState(patch: Partial<State>): State {
  const old = readState();
  const next = { ...old, ...patch };
  next.volume = numv(next.volume);
  if (next.playing !== old.playing) next.changed = Date.now();
  put(stateFile, JSON.stringify(next));
  sync(next);
  return next;
}

async function background(name: string, context?: Record<string, boolean>) {
  try {
    await launchCommand({ name, type: LaunchType.Background, context });
  } catch {
    return;
  }
}

export const refreshToggle = () => background("toggle", { refresh: true });

export const refreshMenuBar = () => Promise.all([background("menu-bar"), refreshToggle()]);

export const toggle = () => writeState({ playing: !readState().playing });

export function stuck(state: State) {
  if (state.playing || Date.now() - state.changed < 8000 || !hostAlive()) return false;
  try {
    const status = JSON.parse(readFileSync(statusFile, "utf8"));
    const level: number[] = JSON.parse(status.page).level || [];
    if (Date.now() - status.at > 5000 || !level.some((v) => v > 0)) return false;
  } catch {
    return false;
  }
  put(pidFile, "0");
  return true;
}

export function silentBecause(state: State): string | null {
  if (!state.playing) return null;
  const link = linkOf(currentStyle(state));
  if (state.volume === 0 && !(link && link.t === "au")) return "the music volume is 0%";
  try {
    const out = execFileSync("/usr/bin/osascript", ["-e", "get volume settings"], { timeout: 1500, encoding: "utf8" });
    if (/output muted:true/.test(out)) return "your Mac is muted";
    if (/output volume:0\b/.test(out)) return "your Mac's volume is all the way down";
  } catch {
    return null;
  }
  return null;
}

export const summary = (state: State) =>
  state.playing ? "Now playing " + currentStyle(state).label + ". Press ↵ to stop" : "Music is off. Press ↵ to play";

export const pick = (id: string) => writeState({ style: id, playing: true });

export const setVolume = (v: number) => writeState({ volume: numv(v) });

export function toggleFavorite(id: string) {
  const favs = readState().favs;
  return writeState({ favs: favs.indexOf(id) >= 0 ? favs.filter((x) => x !== id) : favs.concat([id]) });
}

export function removeStyle(id: string) {
  const state = readState();
  const patch: Partial<State> = {
    custom: state.custom.filter((r) => r.id !== id),
    favs: state.favs.filter((x) => x !== id),
  };
  if (state.style === id) patch.style = DEFAULTS.style;
  return writeState(patch);
}

export function addLink(url: string): { state?: State; error?: string } {
  const link = parseLink(url);
  if (!link)
    return {
      error: /youtu[.]?be/i.test(url)
        ? "YouTube does not play here. Use a SoundCloud or audio link."
        : "Paste a SoundCloud or audio link that starts with https.",
    };
  let last = link.path.split("/").filter(Boolean).pop() || "";
  try {
    last = decodeURIComponent(last);
  } catch {
    last = String(last);
  }
  const name =
    link.t === "sc" ? last.split("-").join(" ") || "SoundCloud" : last.replace(/[.][a-z0-9]+$/i, "") || link.host;
  const id = "link-" + Math.random().toString(36).slice(2, 8);
  const rec: CustomRecord = {
    id,
    label: name.slice(0, 20),
    desc: "Plays from " + link.host.replace(/^www[.]/, "") + ".",
    url: link.href,
  };
  return { state: writeState({ custom: readState().custom.concat([rec]), style: id, playing: true }) };
}

const RANGE: Record<string, [number, number]> = {
  root: [30, 64],
  chord: [3, 20],
  cutoff: [500, 3500],
  pad: [0, 1],
  ping: [0, 0.4],
  pingOct: [1, 3],
  pluck: [0, 0.6],
  bell: [0, 0.3],
  bass: [0, 1],
  noise: [0, 0.6],
  noiseCut: [300, 4000],
  drum: [0, 0.4],
  wet: [0, 1],
  delay: [0.2, 1.2],
  fb: [0, 0.7],
  beat: [0.3, 1.5],
};

export function addCustom(raw: Record<string, unknown>): { state: State; style: Style } {
  const state = readState();
  const taken = allStyles(state).map((s) => s.id);
  const label = String(raw.label || raw.id || "My style")
    .trim()
    .slice(0, 20);
  const base =
    String(raw.id || label)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "my-style";
  let id = base;
  for (let i = 2; taken.indexOf(id) >= 0; i++) id = base + "-" + i;
  const rec: CustomRecord = { id, label, desc: String(raw.desc || "Your own style.").trim() };
  Object.keys(RANGE).forEach((k) => {
    const n = Number(raw[k]);
    if (raw[k] === undefined || raw[k] === null || raw[k] === "" || !isFinite(n)) return;
    rec[k] = Math.min(RANGE[k][1], Math.max(RANGE[k][0], n));
  });
  if (ints(raw.scale).length) rec.scale = ints(raw.scale).join(" ");
  if (ints(raw.prog).length) rec.prog = ints(raw.prog).join(" ");
  if (WAVES.indexOf(String(raw.wave)) >= 0) rec.wave = String(raw.wave);
  if (String(raw.ncol) in NOISE) rec.ncol = String(raw.ncol);
  const next = writeState({ custom: state.custom.concat([rec]), style: id, playing: true });
  return { state: next, style: currentStyle(next) };
}

export function signal(kind: string) {
  const state = readState();
  if (kind === "working") return writeState({ crew: 1 });
  if (kind === "waiting") return writeState({ chime: { n: state.chime.n + 1, k: 1 } });
  return writeState({ crew: 0, chime: { n: state.chime.n + 1, k: 0 } });
}

export function grouped(state: State) {
  const all = allStyles(state);
  const out: { name: string; items: Style[] }[] = [];
  const favs = all.filter((s) => state.favs.indexOf(s.id) >= 0);
  if (favs.length) out.push({ name: "Favorites", items: favs });
  GROUPS.concat(["Yours"]).forEach((name) => {
    const items = all.filter((s) => s.group === name);
    if (items.length) out.push({ name, items });
  });
  return out;
}
