import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { cuewakeScheme } from "./link";

export type Place = {
  kind: "app" | "website" | "page" | "folder" | "document";
  name: string;
  bundleId?: string;
  url?: string;
};
export type Cue = {
  id: string;
  kind: "note" | "checklist" | "link" | "file";
  text: string;
  detail?: string;
  status: "waiting" | "later";
  createdAt: string;
  laterUntil?: string;
  reminderAt?: string;
  place: Place;
};
export type Snapshot = { version: number; updatedAt: string; cues: Cue[] };

/** Written by Cuewake next to its own data; read-only here. */
export function snapshotPath(): string {
  const folder = cuewakeScheme() === "cuewake-sandbox" ? "Cuewake Sandbox" : "Cuewake";
  return join(homedir(), "Library", "Application Support", folder, "Integrations", "cues-v1.json");
}

/** Reads a file Cuewake writes. undefined when it isn't there (no app, or nothing written yet); other failures throw. */
async function readCuewakeFile(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw new Error("Couldn't read Cuewake's data. Check that Raycast can access your Library folder.");
  }
}

function parseCuewakeJSON(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("Cuewake's data couldn't be read. Open Cuewake once to rewrite it.");
  }
}

const unsupported = () =>
  new Error("This Cuewake version writes data this extension doesn't know yet. Update the extension.");

/** undefined only when the file isn't there; a file that can't be read or understood throws, so the view can show it. */
export async function readSnapshot(): Promise<Snapshot | undefined> {
  const raw = await readCuewakeFile(snapshotPath());
  if (raw === undefined) return undefined;
  const empty: Snapshot = { version: 1, updatedAt: "", cues: [] };
  const parsed = parseCuewakeJSON(raw) as Snapshot;
  if (parsed?.version !== 1 || !Array.isArray(parsed.cues)) throw unsupported();
  const cues = parsed.cues
    .filter((cue) => typeof cue?.text === "string" && typeof cue.place?.name === "string")
    .map((cue) => ({ ...cue, id: String(cue.id) }));
  return { ...empty, updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "", cues };
}

export type Sections = { here: Cue[]; due: Cue[]; elsewhere: Cue[]; later: Cue[] };

/** Here first, then reminders due by the end of today, then the rest, then Later. */
export function sections(cues: Cue[], hereBundleId: string | undefined, now = new Date()): Sections {
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const result: Sections = { here: [], due: [], elsewhere: [], later: [] };
  const newest = (a: Cue, b: Cue) => Date.parse(b.createdAt) - Date.parse(a.createdAt);
  for (const cue of [...cues].sort(newest)) {
    if (cue.status === "later") result.later.push(cue);
    else if (
      hereBundleId &&
      cue.place.bundleId === hereBundleId &&
      cue.place.kind !== "website" &&
      cue.place.kind !== "page"
    )
      result.here.push(cue);
    else if (cue.reminderAt && Date.parse(cue.reminderAt) <= endOfToday.getTime()) result.due.push(cue);
    else result.elsewhere.push(cue);
  }
  result.due.sort((a, b) => Date.parse(a.reminderAt ?? "") - Date.parse(b.reminderAt ?? ""));
  result.later.sort((a, b) => Date.parse(a.laterUntil ?? "") - Date.parse(b.laterUntil ?? ""));
  return result;
}

/** "40 min ago", "2 h ago", "yesterday", "Mon". */
export function ago(iso: string, now = new Date()): string {
  const minutes = Math.round((now.getTime() - Date.parse(iso)) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} h ago`;
  if (minutes < 48 * 60) return "yesterday";
  return new Date(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

export function clock(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return date.toDateString() === now.toDateString()
    ? time
    : `${date.toLocaleDateString(undefined, { weekday: "short" })} ${time}`;
}

/** Same times as the notch's Do Later menu. */
export function laterChoices(now = new Date()): { title: string; until: Date }[] {
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  return [
    { title: "In 10 Minutes", until: new Date(now.getTime() + 10 * 60000) },
    { title: "In 30 Minutes", until: new Date(now.getTime() + 30 * 60000) },
    { title: "In 1 Hour", until: new Date(now.getTime() + 60 * 60000) },
    { title: "Tomorrow Morning", until: tomorrow },
  ];
}

export type TrailPlace = {
  key: string;
  kind: "page" | "document" | "folder" | "project" | "app";
  name: string;
  appName?: string;
  bundleId?: string;
  url?: string;
  engaged: number;
  lastActive: string;
  leftAt?: string;
  leftReason?: "chat" | "locked" | "idle" | "switched";
  leftTo?: string;
  closed: boolean;
  score: number;
};
export type Trail = { version: number; updatedAt: string; current?: string; places: TrailPlace[] };

/** undefined only when the file isn't there; a file that can't be read or understood throws, so the view can show it. */
export async function readTrail(): Promise<Trail | undefined> {
  const raw = await readCuewakeFile(snapshotPath().replace(/cues-v1\.json$/, "trail-v1.json"));
  if (raw === undefined) return undefined;
  const empty: Trail = { version: 1, updatedAt: "", places: [] };
  const parsed = parseCuewakeJSON(raw) as Trail;
  if (parsed?.version !== 1 || !Array.isArray(parsed.places)) throw unsupported();
  const places = parsed.places
    .filter((place) => typeof place?.key === "string" && typeof place?.name === "string")
    .map((place) => ({
      ...place,
      score: Number(place.score) || 0,
      url: typeof place.url === "string" ? place.url : undefined,
    }));
  return {
    ...empty,
    updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
    current: typeof parsed.current === "string" ? parsed.current : undefined,
    places,
  };
}

/** Ranked places only (Cuewake scores them), never the one you're in. */
export function recentPlaces(trail: Trail | undefined): TrailPlace[] {
  return (trail?.places ?? [])
    .filter((place) => place.score > 0 && place.leftAt && place.key !== trail?.current)
    .sort((a, b) => b.score - a.score);
}

/** "25 min · left for Slack · 10 min ago" */
export function trailLine(place: TrailPlace, now = new Date()): string {
  const minutes = Math.max(1, Math.round(place.engaged / 60));
  const worked =
    minutes >= 60
      ? `${Math.floor(minutes / 60)} h ${minutes % 60 ? `${minutes % 60} min` : ""}`.trim()
      : `${minutes} min`;
  const cause =
    place.leftReason === "chat"
      ? `left for ${place.leftTo ?? "a message"}`
      : place.leftReason === "locked"
        ? "screen locked"
        : place.leftReason === "idle"
          ? "went idle"
          : place.leftTo
            ? `switched to ${place.leftTo}`
            : "left";
  return `${worked} · ${cause} · ${ago(place.leftAt ?? place.lastActive, now)}`;
}

/** "framer.com", "youtu.be/_NRuT_d1PZE": the part of a link a person recognises. */
export function readableLink(value: string): string {
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, "");
    const path = url.pathname === "/" ? "" : url.pathname.replace(/\/$/, "");
    const short = host + path;
    return short.length > 48 ? `${short.slice(0, 47)}…` : short;
  } catch {
    return value;
  }
}

function shorten(value: string, limit = 32): string {
  return value.length > limit ? `${value.slice(0, limit - 1).trimEnd()}…` : value;
}

/** What a cue row shows: your own words first, then what they belong to. */
export function cueLine(cue: Cue): { title: string; subtitle?: string } {
  switch (cue.kind) {
    case "checklist":
      return { title: cue.detail ? `${cue.text} · ${cue.detail}` : cue.text };
    case "link": {
      const link = readableLink(cue.text);
      return cue.detail ? { title: cue.detail, subtitle: link } : { title: link };
    }
    case "file":
      return cue.detail ? { title: cue.detail, subtitle: cue.text } : { title: cue.text };
    default:
      return { title: cue.text };
  }
}

/** The place, short: a site by its address, anything else by its name. */
export function placeLabel(place: Place): string {
  if ((place.kind === "website" || place.kind === "page") && place.url) return readableLink(place.url).split("/")[0];
  return shorten(place.name);
}
