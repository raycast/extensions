import { type ChildProcess, execFile, spawn } from "child_process";
import { existsSync, mkdirSync, promises as fs, writeFileSync } from "fs";
import { deflateSync } from "zlib";
import { promisify } from "util";
import { join } from "path";
import { pathToFileURL } from "url";
import { environment } from "@raycast/api";
import { gridSize } from "./detail-layout";
import { addDays, dayKey, formatTime, isDeclined, sameDay, startOfDay } from "./event-basics";
import { stopChild } from "./stop-child";
import { dateSpan } from "./text";
import { CalendarAccessError, helperPath } from "./utils";

export { addDays, dayKey, formatTime, isDeclined, sameDay, startOfDay };

const execFileAsync = promisify(execFile);

/* ------------------------------------------------------------------ *
 * Types (mirror the helper's `events` output)
 * ------------------------------------------------------------------ */

export interface Attendee {
  name: string;
  email: string;
  status: string;
  isMe: boolean;
}

export interface CalEvent {
  id: string;
  title: string;
  /** ISO 8601 with local offset. */
  start: string;
  end: string;
  /**
   * Original occurrence start for recurring events; "" otherwise. For one moved off its series
   * (`recurring` false), macOS gives the original start only to a program linked with the macOS 26
   * SDK or later, and the new start to others. Xcode 27 marks the helper with the older SDK its
   * package names, so don't rely on this unless `recurring`.
   */
  occurrence: string;
  allDay: boolean;
  recurring: boolean;
  location: string;
  url: string;
  notes: string;
  status: "confirmed" | "tentative" | "canceled" | "none";
  /** The current user's RSVP, "" when the user is not an attendee. */
  myStatus: string;
  organizer: string;
  attendees: Attendee[];
  calendarId: string;
  calendarTitle: string;
  calendarColor: string;
}

type EventsResult =
  | { ok: true; events: CalEvent[] }
  | { ok: false; error: "denied" | "timeout" | "usage" | "internal"; message?: string };

/**
 * Read-only event fetch through the EventKit helper. `calendarIds` undefined = every
 * calendar EventKit publishes; an empty array = nothing (the helper enforces that too).
 */
export async function listEvents(from: Date, to: Date, calendarIds?: string[]): Promise<CalEvent[]> {
  if (calendarIds && calendarIds.length === 0) return [];

  const bin = helperPath();
  const args = [
    "events",
    String(Math.floor(from.getTime() / 1000)),
    String(Math.ceil(to.getTime() / 1000)),
    JSON.stringify(calendarIds ?? null),
  ];

  let stdout: string;
  try {
    ({ stdout } = await execFileAsync(bin, args, { timeout: 15000, maxBuffer: 32 * 1024 * 1024 }));
  } catch (e) {
    // Non-zero exit still carries the JSON envelope on stdout.
    const payload = (e as { stdout?: string }).stdout;
    if (!payload) throw e;
    stdout = payload;
  }

  const parsed = JSON.parse(stdout) as EventsResult;
  if (!parsed.ok) {
    if (parsed.error === "denied") {
      throw new CalendarAccessError(
        "denied",
        parsed.message ?? "Grant Raycast calendar access in System Settings › Privacy & Security › Calendars.",
      );
    }
    if (parsed.error === "timeout") {
      throw new CalendarAccessError("timeout", parsed.message ?? "EventKit did not respond in time.");
    }
    throw new Error(parsed.message ?? `The calendar helper failed (${parsed.error})`);
  }
  return parsed.events;
}

/** Yesterday through a week out: enough to cover an event in progress and the next one. */
export async function loadUpcoming(calendarIds?: string[]): Promise<CalEvent[]> {
  const today = startOfDay(new Date());
  return listEvents(addDays(today, -1), addDays(today, 8), calendarIds);
}

/**
 * Asks EventKit to pull remote calendars now (the helper's `refresh`), so an event created through
 * the Google API shows up sooner. Best effort: the calendar watch catches it on the next sync anyway.
 */
export async function refreshSources(): Promise<void> {
  try {
    await execFileAsync(helperPath(), ["refresh"], { timeout: 15000 });
  } catch {
    // ignored: see above
  }
}

/* ------------------------------------------------------------------ *
 * Local-date helpers. All arithmetic goes through the Date(y, m, d)
 * constructor so DST transitions never shift a day.
 * ------------------------------------------------------------------ */

export function firstOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** Same day-of-month `n` months away, clamped (Jan 31 + 1 → Feb 28/29). */
export function addMonthsClamped(d: Date, n: number): Date {
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), last));
}

export function parseDayKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Weeks start on Sunday. Returns every day shown in the month's grid, in whole weeks: at least `minWeeks`. */
export function monthGrid(month: Date, minWeeks = 0): Date[] {
  const first = firstOfMonth(month);
  const start = addDays(first, -first.getDay());
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const weeks = Math.max(minWeeks, Math.ceil((first.getDay() + daysInMonth) / 7));
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
}

/**
 * Bucket events by every local day they overlap. EventKit ends all-day events at
 * 23:59:59 on their last day, and zero-length events still belong to their start day.
 */
export function eventsByDay(events: CalEvent[], days: Date[]): Map<string, CalEvent[]> {
  const map = new Map<string, CalEvent[]>(days.map((d) => [dayKey(d), []]));
  for (const e of events) {
    const s = new Date(e.start);
    const en = new Date(e.end);
    for (let d = startOfDay(s); d < en || sameDay(d, s); d = addDays(d, 1)) {
      map.get(dayKey(d))?.push(e);
      if (d > days[days.length - 1]) break;
    }
  }
  // All-day first, then by start time.
  for (const list of map.values()) {
    list.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
  }
  return map;
}

/* ------------------------------------------------------------------ *
 * Formatting + meeting links
 * ------------------------------------------------------------------ */

export function formatRange(e: CalEvent, onDay?: Date): string {
  if (e.allDay) return "All day";
  const s = new Date(e.start);
  const en = new Date(e.end);
  // Multi-day timed events: show the part relevant to the day being viewed, and the dates on the days between.
  if (onDay && !sameDay(s, en)) {
    if (sameDay(s, onDay)) return `${formatTime(s)} →`;
    if (sameDay(en, onDay)) return `→ ${formatTime(en)}`;
    return dateSpan(s, en);
  }
  return `${formatTime(s)} – ${formatTime(en)}`;
}

const MEETING_PATTERNS = [
  /https?:\/\/(?:[\w-]+\.)?zoom\.us\/(?:j|my|w|s)\/[^\s<>"')\]]+/i,
  /https?:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}[^\s<>"')\]]*/i,
  /https?:\/\/teams\.microsoft\.com\/l\/meetup-join\/[^\s<>"')\]]+/i,
  /https?:\/\/teams\.live\.com\/meet\/[^\s<>"')\]]+/i,
  /https?:\/\/[\w-]+\.webex\.com\/[^\s<>"')\]]+/i,
  /https?:\/\/(?:[\w-]+\.)?whereby\.com\/[^\s<>"')\]]+/i,
  /https?:\/\/facetime\.apple\.com\/join[^\s<>"')\]]+/i,
  /https?:\/\/app\.slack\.com\/huddle\/[^\s<>"')\]]+/i,
];

/** First recognized conference link in url → location → notes, the same order Raycast uses. */
export function meetingLink(e: CalEvent): string | undefined {
  for (const field of [e.url, e.location, e.notes]) {
    if (!field) continue;
    for (const re of MEETING_PATTERNS) {
      const m = field.match(re);
      if (m) return m[0];
    }
  }
  return undefined;
}

/**
 * Escape characters that would break inline Markdown. Brackets are deliberately left alone:
 * Raycast's Markdown supports LaTeX, so `\[` opens a display-math block and swallows the rest
 * of the document. `$` is escaped for the same reason (inline math).
 */
export function mdEscape(s: string): string {
  return s.replace(/([\\`*_|<>#$~])/g, "\\$1");
}

/* ------------------------------------------------------------------ *
 * Month grid images (drawn by the helper's `renderMonth`)
 * ------------------------------------------------------------------ */

export interface RenderCell {
  day: number;
  inMonth: boolean;
  today: boolean;
  /** Up to four calendar colors, #RRGGBB. */
  dots: string[];
}

export interface MonthRender {
  /** Cell index → file:// URL of the grid image with that cell selected. */
  urls: string[];
  width: number;
  height: number;
}

/**
 * US-style week number for a Sunday-start row: week 1 is the week containing Jan 1.
 * Uses the row's Saturday, so the row spanning New Year counts as week 1 of the new year.
 */
export function weekNumber(sunday: Date): number {
  const sat = addDays(sunday, 6);
  const jan1 = new Date(sat.getFullYear(), 0, 1);
  const dayOfYear = Math.round((startOfDay(sat).getTime() - jan1.getTime()) / 86400000);
  return Math.floor((dayOfYear + jan1.getDay()) / 7) + 1;
}

/** Relative luminance of #RRGGBB, 0–1. */
function luminance(hex: string): number {
  const v = parseInt(hex.replace("#", ""), 16);
  return (0.2126 * ((v >> 16) & 255) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)) / 255;
}

/** False for calendar colors that vanish against the window (e.g. #F0F0F0 in light mode). */
export function isVisibleColor(hex: string, dark: boolean): boolean {
  const l = luminance(hex);
  return dark ? l >= 0.12 : l <= 0.85;
}

function hexToHsl(hex: string): [number, number, number] {
  const v = parseInt(hex.replace("#", ""), 16);
  const r = ((v >> 16) & 255) / 255;
  const g = ((v >> 8) & 255) / 255;
  const b = (v & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  let r = l;
  let g = l;
  let b = l;
  if (s !== 0) {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue(p, q, h + 1 / 3);
    g = hue(p, q, h);
    b = hue(p, q, h - 1 / 3);
  }
  const x = (n: number) =>
    Math.round(n * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${x(r)}${x(g)}${x(b)}`;
}

/* ------------------------------------------------------------------ *
 * Small PNGs drawn here (the all-day marker, a blank), and calendar colors
 * ------------------------------------------------------------------ */

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function inRoundedRect(px: number, py: number, x0: number, y0: number, x1: number, y1: number, r: number): boolean {
  const cx = Math.min(Math.max(px, x0 + r), x1 - r);
  const cy = Math.min(Math.max(py, y0 + r), y1 - r);
  return Math.hypot(px - cx, py - cy) <= r;
}

/** Minimum luma a calendar color needs to read against Raycast's dark window. */
const DARK_MIN_LUMA = 0.28;

/**
 * The color to draw a calendar in. In dark mode, colors too dark to see (navy, deep purple)
 * are lightened just enough to clear DARK_MIN_LUMA, keeping hue and saturation so they stay
 * recognisably the same calendar. Light mode is unchanged; near-white colors there are drawn
 * as rings by the helper instead.
 */
export function displayColor(hex: string, dark: boolean): string {
  if (!dark || !/^#[0-9A-F]{6}$/i.test(hex) || luminance(hex) >= DARK_MIN_LUMA) return hex;
  const [h, s, l] = hexToHsl(hex);
  for (let next = l + 0.02; next <= 0.9; next += 0.02) {
    const out = hslToHex(h, s, next);
    if (luminance(out) >= DARK_MIN_LUMA) return out;
  }
  return hslToHex(h, s, 0.9);
}

/* ------------------------------------------------------------------ *
 * Day load: event count and booked time, for the list rows
 * ------------------------------------------------------------------ */

export interface DayLoad {
  count: number;
  /** Booked minutes: the union of timed events, clipped to the day, so overlaps count once. */
  minutes: number;
}

/** Timed, non-declined events on a day and the time they cover. All-day events are left out. */
export function dayLoad(day: Date, events: CalEvent[]): DayLoad {
  const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const dayEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  const spans = events
    .filter((e) => !e.allDay && !isDeclined(e))
    .map((e) => [Math.max(new Date(e.start).getTime(), dayStart), Math.min(new Date(e.end).getTime(), dayEnd)])
    .sort((x, y) => x[0] - y[0]);
  let ms = 0;
  let curStart = -Infinity;
  let curEnd = -Infinity;
  for (const [s, e] of spans) {
    if (s > curEnd) {
      if (curEnd > curStart) ms += curEnd - curStart;
      curStart = s;
      curEnd = e;
    } else curEnd = Math.max(curEnd, e);
  }
  if (curEnd > curStart) ms += curEnd - curStart;
  return { count: spans.length, minutes: Math.round(ms / 60000) };
}

const BOX = 32; // px: a 16pt icon at 2x

/** Composites an antialiased rounded rectangle onto a BOX x BOX straight-alpha RGBA buffer. */
function paint(
  px: Buffer,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  rgb: [number, number, number],
  alpha: number,
  hole?: [number, number, number, number, number],
) {
  const N = 4;
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(BOX, Math.ceil(y1)); y++) {
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(BOX, Math.ceil(x1)); x++) {
      let hits = 0;
      for (let i = 0; i < N; i++)
        for (let j = 0; j < N; j++) {
          const sx = x + (i + 0.5) / N;
          const sy = y + (j + 0.5) / N;
          if (!inRoundedRect(sx, sy, x0, y0, x1, y1, r)) continue;
          if (hole && inRoundedRect(sx, sy, hole[0], hole[1], hole[2], hole[3], hole[4])) continue;
          hits++;
        }
      if (!hits) continue;
      const sa = (hits / (N * N)) * alpha;
      const o = (y * BOX + x) * 4;
      const da = px[o + 3] / 255;
      const oa = sa + da * (1 - sa);
      for (let c = 0; c < 3; c++) px[o + c] = Math.round((rgb[c] * sa + px[o + c] * da * (1 - sa)) / oa);
      px[o + 3] = Math.round(oa * 255);
    }
  }
}

const allDayMarkers = new Set<string>();

/** A small neutral open ring, shown left of the date on days with all-day events. */
export function allDayMarker(dark: boolean): string {
  const dir = join(environment.supportPath, "slots");
  const file = join(dir, `allday-${dark ? "dark" : "light"}.png`);
  if (!allDayMarkers.has(file)) {
    if (!existsSync(file)) {
      const px = Buffer.alloc(BOX * BOX * 4);
      const c = BOX / 2;
      const gray: [number, number, number] = dark ? [160, 160, 160] : [138, 138, 138];
      paint(px, c - 6, c - 6, c + 6, c + 6, 6, gray, 1, [c - 3.8, c - 3.8, c + 3.8, c + 3.8, 3.8]);
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, rgbaPng(BOX, BOX, px));
    }
    allDayMarkers.add(file);
  }
  return file;
}

const TRANSPARENT = { file: "" };

/** A 1x1 transparent PNG, for rows that need an icon slot kept but nothing shown. */
export function transparentIcon(): string {
  if (TRANSPARENT.file) return TRANSPARENT.file;
  const dir = join(environment.supportPath, "strips");
  const file = join(dir, "blank.png");
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, rgbaPng(1, 1, Buffer.alloc(4)));
  }
  TRANSPARENT.file = file;
  return file;
}

function rgbaPng(width: number, height: number, rgba: Buffer): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    rows.push(Buffer.concat([Buffer.from([0]), rgba.subarray(y * width * 4, (y + 1) * width * 4)]));
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(Buffer.concat(rows))),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/* ------------------------------------------------------------------ *
 * Live updates
 * ------------------------------------------------------------------ */

/**
 * Runs the helper's `watch` and calls `onChange` whenever the calendar database changes. Returns a
 * stop function. The helper also exits by itself when this process goes away (its stdin closes).
 * Without the helper there are no live updates; the event queries report it missing.
 */
export function watchCalendars(onChange: () => void): () => void {
  let child: ChildProcess;
  try {
    // A binary that exists but can't run (ENOEXEC) throws here rather than emitting "error".
    child = spawn(helperPath(), ["watch"], { stdio: ["pipe", "pipe", "ignore"] });
  } catch {
    return () => undefined;
  }
  child.on("error", () => undefined);
  child.stdout?.on("data", (d: Buffer) => {
    if (d.toString().includes("changed")) onChange();
  });
  return () => {
    child.stdin?.end();
    stopChild(child);
  };
}

const KEEP_RENDER_SETS = 16; // current month ± 1, across a few calendar scopes

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Up to four distinct calendar colors for a day, in event order, skipping declined/canceled events. */
export function dayDots(events: CalEvent[]): string[] {
  const seen: string[] = [];
  for (const e of events) {
    if (isDeclined(e) || !e.calendarColor || seen.includes(e.calendarColor)) continue;
    seen.push(e.calendarColor);
    if (seen.length === 4) break;
  }
  return seen;
}

export interface NewEvent {
  calendarId: string;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  location?: string;
}

/** Creates one event through EventKit (the helper's `addEvent`). Resolves to the new event's id. */
export function addEvent(e: NewEvent): Promise<string> {
  const payload = JSON.stringify({
    calendarId: e.calendarId,
    title: e.title,
    start: e.start.getTime() / 1000,
    end: e.end.getTime() / 1000,
    allDay: e.allDay,
    location: e.location ?? "",
  });
  return new Promise((resolve, reject) => {
    const child = spawn(helperPath(), ["addEvent"]);
    let out = "";
    const timer = setTimeout(() => stopChild(child), 15000);
    child.stdout.on("data", (d) => (out += d));
    child.on("error", reject);
    child.on("close", () => {
      clearTimeout(timer);
      try {
        const r = JSON.parse(out) as { ok: boolean; id?: string; error?: string; message?: string };
        if (r.ok) resolve(r.id ?? "");
        else if (r.error === "denied") reject(new CalendarAccessError("denied", r.message ?? "Calendar access denied"));
        else reject(new Error(r.message ?? r.error ?? "Couldn't create the event"));
      } catch {
        reject(new Error(out.trim() || "The calendar helper returned nothing"));
      }
    });
    child.stdin.end(payload);
  });
}

function runHelperWithStdin(args: string[], input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(helperPath(), args);
    let out = "";
    let err = "";
    const timer = setTimeout(() => stopChild(child), 15000);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error(`Calendar helper ${args[0]} exited ${code}: ${out || err}`.trim()));
    });
    child.stdin.end(input);
  });
}

/**
 * One PNG per possible selection, written under a content-addressed directory so Raycast
 * never shows a stale cached image and re-opening a month costs nothing.
 */
export async function renderMonthImages(
  weekNumbers: number[],
  cells: RenderCell[],
  dark: boolean,
): Promise<MonthRender> {
  cells = cells.map((c) => ({ ...c, dots: c.dots.map((d) => displayColor(d, dark)) }));
  // Bump `v` whenever the helper draws differently, so images drawn the old way aren't reused.
  const key = hash(JSON.stringify({ weekNumbers, cells, dark, v: 7 }));
  const root = join(environment.supportPath, "month-render");
  const dir = join(root, key);
  const files = cells.map((_, i) => `${i}.png`);

  if (!files.every((f) => existsSync(join(dir, f)))) {
    await runHelperWithStdin(
      ["renderMonth"],
      JSON.stringify({
        outDir: dir,
        scale: 2,
        dark,
        weekNumbers,
        cells,
        renders: files.map((file, selected) => ({ selected, file })),
      }),
    );
    await pruneRenders(root, key);
  }

  return {
    urls: files.map((f) => pathToFileURL(join(dir, f)).href),
    ...gridSize(),
  };
}

async function pruneRenders(root: string, keep: string): Promise<void> {
  try {
    const names = await fs.readdir(root);
    const entries = await Promise.all(
      names.map(async (name) => ({ name, mtime: (await fs.stat(join(root, name))).mtimeMs })),
    );
    const stale = entries
      .filter((e) => e.name !== keep)
      .sort((a, b) => b.mtime - a.mtime)
      .slice(KEEP_RENDER_SETS - 1);
    await Promise.all(stale.map((e) => fs.rm(join(root, e.name), { recursive: true, force: true })));
  } catch {
    // pruning is best-effort
  }
}

/**
 * Calendar.app deep link. Recurring events need the occurrence's UTC start in the path,
 * or Calendar opens the series' first instance.
 */
export function calendarAppUrl(e: CalEvent): string {
  const id = encodeURIComponent(e.id);
  if (e.recurring && e.occurrence) {
    const utc = new Date(e.occurrence)
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
    return `ical://ekevent/${utc}/${id}?method=show&options=more`;
  }
  return `ical://ekevent/${id}?method=show&options=more`;
}

/** Open Calendar.app's day view on `d`. Sets day 1 first so month changes never overflow. */
export async function showDayInCalendar(d: Date): Promise<void> {
  const script = `tell application "Calendar"
  activate
  set t to current date
  set day of t to 1
  set year of t to ${d.getFullYear()}
  set month of t to ${d.getMonth() + 1}
  set day of t to ${d.getDate()}
  switch view to day view
  view calendar at t
end tell`;
  await execFileAsync("osascript", ["-e", script]);
}
