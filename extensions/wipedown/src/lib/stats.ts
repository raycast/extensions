import { environment } from "@raycast/api";
import fs from "node:fs";
import path from "node:path";

/** One line of history.jsonl, written by the engine when a clean ends. */
export interface Session {
  start: string;
  end: string;
  seconds: number;
  reason: "chord" | "timeout" | "stopped" | "button" | "esc";
  lock: "all" | "keyboard" | "trackpad";
  overlay: "map" | "black" | "white";
  theme: string;
  /** every world visited in this clean (both ⌥ switches worlds mid-clean) */
  themes?: string[];
  grade: "S" | "A" | "B" | "C" | "D" | "screen";
  score: number;
  xp: number;
  maxCombo: number;
  events: number;
  keysHit?: number;
  keysTotal?: number;
  hit?: string[];
  missed?: string[];
  rowsCleared?: string[];
  fullSweepSeconds?: number;
  newBest?: boolean;
  trackpadCoverage?: number;
}

export const THEMES = [
  { id: "greenhouse", name: "Greenhouse", line: "Wiped keys sprout. The vines climb as you clean.", icon: "🌱" },
  { id: "neon", name: "Neon Night", line: "Every key lights a window. A billboard keeps score.", icon: "🌃" },
  { id: "deepsea", name: "Deep Sea", line: "Rinsed keys send bubbles up. Please don't tap the glass.", icon: "🫧" },
  { id: "cosmos", name: "Cosmos", line: "Each key becomes a star, joined in the order you wiped.", icon: "✨" },
  { id: "museum", name: "Museum", line: "Gold polish, velvet ropes, and a wall label for your keyboard.", icon: "🖼️" },
  { id: "crime", name: "Crime Scene", line: "Every key dusted for prints. The crumb did it.", icon: "🔎" },
  { id: "classic", name: "Classic", line: "Just the map. Quiet and fast.", icon: "⌨️" },
] as const;

export function visited(history: Session[], id: string): boolean {
  return history.some((s) => s.theme === id || s.themes?.includes(id));
}

export function themeName(id: string): string {
  return THEMES.find((t) => t.id === id)?.name ?? id;
}

const historyFile = () => path.join(environment.supportPath, "history.jsonl");

export function readHistory(): Session[] {
  let text = "";
  try {
    text = fs.readFileSync(historyFile(), "utf8");
  } catch {
    return [];
  }
  const out: Session[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const s = JSON.parse(line) as Session;
      if (s.start && typeof s.xp === "number") out.push(s);
    } catch {
      // a torn line from a crash: skip it, keep the rest
    }
  }
  return out.sort((a, b) => b.start.localeCompare(a.start));
}

export function bestSweep(history: Session[]): number | undefined {
  const times = history.map((s) => s.fullSweepSeconds).filter((n): n is number => typeof n === "number");
  return times.length ? Math.min(...times) : undefined;
}

// ---------- levels ----------

const TITLES = [
  "Dust Bunny",
  "Crumb Spotter",
  "Smudge Scout",
  "Wipe Apprentice",
  "Sparkle Technician",
  "Polish Pro",
  "Spotless Sage",
  "Pristine Legend",
  "Keeper of the Clean Keys",
];

/** XP needed to reach level n (1-based): 0, 100, 300, 600, 1000, … */
const xpFor = (level: number) => (50 * (level - 1) * level) as number;

export interface Level {
  level: number;
  title: string;
  xp: number;
  into: number;
  span: number;
}

export function levelFor(xp: number): Level {
  let level = 1;
  while (xp >= xpFor(level + 1)) level++;
  const title =
    TITLES[Math.min(level, TITLES.length) - 1] + (level > TITLES.length ? ` ${level - TITLES.length + 1}` : "");
  return { level, title, xp, into: xp - xpFor(level), span: xpFor(level + 1) - xpFor(level) };
}

export function totalXp(history: Session[]): number {
  return history.reduce((n, s) => n + (s.xp || 0), 0);
}

export function progressBar(fraction: number, width = 20): string {
  const n = Math.round(Math.min(1, Math.max(0, fraction)) * width);
  return "▰".repeat(n) + "▱".repeat(width - n);
}

// ---------- streaks (weeks, never days: a missed day costs nothing) ----------

function weekKey(d: Date): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const year = t.getUTCFullYear();
  const week = Math.ceil(((t.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7);
  return `${year}-${week}`;
}

export function weeklyStreak(history: Session[], now = new Date()): number {
  const weeks = new Set(history.map((s) => weekKey(new Date(s.start))));
  const cursor = new Date(now);
  if (!weeks.has(weekKey(cursor))) cursor.setDate(cursor.getDate() - 7); // this week isn't over yet
  let n = 0;
  while (weeks.has(weekKey(cursor))) {
    n++;
    cursor.setDate(cursor.getDate() - 7);
  }
  return n;
}

export function daysSinceLast(history: Session[], now = new Date()): number | undefined {
  if (!history.length) return undefined;
  return Math.floor((now.getTime() - new Date(history[0].end).getTime()) / 86_400_000);
}

// ---------- achievements ----------

export interface Achievement {
  id: string;
  title: string;
  hint: string;
  icon: string;
  unlockedAt?: string;
}

type Rule = Omit<Achievement, "unlockedAt"> & { test: (s: Session, all: Session[]) => boolean };

const realThemes = THEMES.filter((t) => t.id !== "classic").map((t) => t.id as string);

const RULES: Rule[] = [
  { id: "first", title: "First Wipe", hint: "Finish your first clean.", icon: "🧽", test: () => true },
  {
    id: "sweep",
    title: "Full Sweep",
    hint: "Wipe every key in one clean.",
    icon: "🧹",
    test: (s) => s.fullSweepSeconds !== undefined,
  },
  {
    id: "quick",
    title: "Quick Hands",
    hint: "Full sweep in under 60 seconds.",
    icon: "⏱️",
    test: (s) => (s.fullSweepSeconds ?? 1e9) < 60,
  },
  {
    id: "speed",
    title: "Speedrunner",
    hint: "Full sweep in under 30 seconds.",
    icon: "⚡",
    test: (s) => (s.fullSweepSeconds ?? 1e9) < 30,
  },
  {
    id: "blur",
    title: "Blur",
    hint: "Full sweep in under 15 seconds.",
    icon: "💨",
    test: (s) => (s.fullSweepSeconds ?? 1e9) < 15,
  },
  { id: "spotless", title: "Spotless", hint: "Earn an S grade.", icon: "💎", test: (s) => s.grade === "S" },
  { id: "combo", title: "Combo Artist", hint: "Reach a ×20 combo.", icon: "🔥", test: (s) => s.maxCombo >= 20 },
  {
    id: "thorough",
    title: "Thorough",
    hint: "Every key and 80% of the trackpad in one clean.",
    icon: "🔬",
    test: (s) => s.fullSweepSeconds !== undefined && (s.trackpadCoverage ?? 0) >= 0.8,
  },
  {
    id: "glass",
    title: "Glass Act",
    hint: "Clean your screen with Black Out Screen.",
    icon: "🪟",
    test: (s) => s.overlay !== "map",
  },
  {
    id: "fn",
    title: "Fn Finder",
    hint: "Wipe the fn key. Everyone forgets the fn key.",
    icon: "🌐",
    test: (s) => s.hit?.includes("fn") ?? false,
  },
  {
    id: "owl",
    title: "Night Owl",
    hint: "Clean between midnight and 5 am.",
    icon: "🦉",
    test: (s) => new Date(s.start).getHours() < 5,
  },
  {
    id: "patience",
    title: "Patience",
    hint: "Let a clean of 5 minutes or more run all the way out.",
    icon: "🧘",
    test: (s) => s.reason === "timeout" && s.seconds >= 300,
  },
  {
    id: "tour",
    title: "World Tour",
    hint: "Clean in every theme.",
    icon: "🗺️",
    test: (_s, all) => realThemes.every((t) => all.some((x) => x.theme === t || x.themes?.includes(t))),
  },
  { id: "regular", title: "Regular", hint: "Finish 10 cleans.", icon: "📅", test: (_s, all) => all.length >= 10 },
  { id: "devoted", title: "Devoted", hint: "Finish 50 cleans.", icon: "🏅", test: (_s, all) => all.length >= 50 },
  {
    id: "ritual",
    title: "Ritual",
    hint: "Clean in 4 weeks in a row.",
    icon: "🕯️",
    test: (s, all) => weeklyStreak(all, new Date(s.start)) >= 4, // as of that clean, so it stays earned
  },
];

/** Every achievement with the date it was first earned (replays history oldest-first). */
export function achievements(history: Session[]): Achievement[] {
  const chrono = [...history].reverse();
  return RULES.map(({ test, ...a }) => {
    for (let i = 0; i < chrono.length; i++) {
      if (test(chrono[i], chrono.slice(0, i + 1))) return { ...a, unlockedAt: chrono[i].end };
    }
    return a;
  });
}

// ---------- the keyboard as text, for history details ----------

const ROWS = [
  ["esc", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"],
  ["`", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "=", "delete"],
  ["tab", "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]", "\\"],
  ["caps", "A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "'", "return"],
  ["shift", "Z", "X", "C", "V", "B", "N", "M", ",", ".", "/", "right shift"],
  ["fn", "control", "option", "⌘", "space", "right ⌘", "right option", "←", "↑", "↓", "→"],
];

/** Missed keys shown as ░ blocks so the gaps jump out. */
export function keyboardMap(s: Session): string {
  const hit = new Set(s.hit ?? []);
  return ROWS.map((row) =>
    row
      .map((id) => {
        const k = id.replace(/^right /, ""); // the engine logs the right-hand modifiers as "right …"
        return hit.has(id) ? k : "░".repeat(Math.max(1, Math.min(k.length, 3)));
      })
      .join(" "),
  ).join("\n");
}

export function relative(iso: string, now = new Date()): string {
  const mins = Math.round((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}
