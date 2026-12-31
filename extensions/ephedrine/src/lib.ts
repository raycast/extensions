// Pure helpers, no Raycast imports, so `node --test` can check them.

export const APP_BUNDLE_ID = "io.github.3xyy.ephedrine";
/** The first Ephedrine that answers ephedrine:// links and writes status.json. */
export const MIN_VERSION = "1.3.5";
export const MAX_MINUTES = 30 * 24 * 60; // Ephedrine refuses longer, like its own Custom panel

export type StayAwake = { until: string | null; indefinite: boolean };

/** One Claude or Codex usage limit, as Ephedrine's menu shows it. */
export type Usage = { label: string; percent: number; resetsAt: string | null; windowSeconds: number | null };

/** An agent that asked something and has no answer yet. */
export type Waiting = {
  agent: string;
  kind: "question" | "permission" | "limit";
  folder: string | null;
  since: string;
};

export type Status = {
  format: number;
  version: string;
  pid: number;
  enabled: boolean;
  keepingAwake: boolean;
  headline: string;
  detail: string | null;
  stayAwake: StayAwake | null;
  away: boolean;
  workingSessions: number;
  workingAgents: string[];
  waiting: Waiting[];
  usage: Usage[]; // empty until Ephedrine has fetched it, or without a Claude plan
  updatedAt: string;
};

/**
 * Minutes from what someone typed: "45" (minutes), "45m", "1h30", "1h 30m",
 * "2d", "90 min", "2 hours". Null for anything else or out of range.
 */
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (t === "") return null;
  if (/^\d+$/.test(t)) return inRange(Number(t));
  const re = /(\d+)\s*(d|days?|h|hrs?|hours?|m|mins?|minutes?)(?![a-z])/g;
  let total = 0;
  let matched = "";
  let m: RegExpExecArray | null;
  while ((m = re.exec(t)) !== null) {
    const n = Number(m[1]);
    const unit = m[2][0];
    total += unit === "d" ? n * 1440 : unit === "h" ? n * 60 : n;
    matched += m[0];
  }
  // "1h30": a bare number after hours means minutes.
  const tail = /h(?:rs?|ours?)?\s*(\d+)$/.exec(t);
  if (tail) {
    total += Number(tail[1]);
    matched += tail[1];
  }
  if (matched.replace(/\s/g, "").length !== t.replace(/\s/g, "").length) return null;
  return inRange(total);
}

function inRange(n: number): number | null {
  return Number.isInteger(n) && n >= 1 && n <= MAX_MINUTES ? n : null;
}

/** "45 minutes", "1 hour", "1 hour 30 minutes", "2 days 3 hours". */
export function formatMinutes(total: number): string {
  const d = Math.floor(total / 1440);
  const h = Math.floor((total % 1440) / 60);
  const m = total % 60;
  const part = (n: number, w: string) => (n === 0 ? null : `${n} ${w}${n === 1 ? "" : "s"}`);
  return [part(d, "day"), part(h, "hour"), part(m, "minute")].filter(Boolean).join(" ") || "0 minutes";
}

/** "42 min left", "1 hr 5 min left", "2 days left": time to a Stay Awake end. */
export function timeLeft(until: string, now: Date): string {
  const secs = Math.max(0, Math.round((Date.parse(until) - now.getTime()) / 1000));
  if (secs < 60) return `${secs} s left`;
  const mins = Math.ceil(secs / 60);
  if (mins >= 2880) return `${Math.floor(mins / 1440)} days left`;
  if (mins >= 60) return `${Math.floor(mins / 60)} hr${mins % 60 ? ` ${mins % 60} min` : ""} left`;
  return `${mins} min left`;
}

export const links = {
  stayAwake: (minutes: number) =>
    minutes > 0 ? `ephedrine://stay-awake?minutes=${minutes}` : "ephedrine://stay-awake",
  add: (minutes: number) => `ephedrine://stay-awake/add?minutes=${minutes}`,
  stayAwakeOff: "ephedrine://stay-awake/off",
  away: (s: "on" | "off" | "toggle") => `ephedrine://away/${s}`,
  keepAwake: (s: "on" | "off" | "toggle") => `ephedrine://keep-awake/${s}`,
  settings: "ephedrine://settings",
};

/**
 * status.json as Ephedrine wrote it, or null if it's missing, unreadable, a
 * format we don't know, or from an Ephedrine that is no longer running.
 */
export function parseStatus(text: string | null, pidAlive: (pid: number) => boolean): Status | null {
  if (!text) return null;
  let s: Status;
  try {
    s = JSON.parse(text) as Status;
  } catch {
    return null;
  }
  if (!s || s.format !== 1 || typeof s.pid !== "number" || typeof s.headline !== "string") return null;
  if (!pidAlive(s.pid)) return null;
  const list = <T>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);
  return { ...s, workingAgents: list(s.workingAgents), waiting: list(s.waiting), usage: list(s.usage) };
}

/** "1.3.10" >= "1.3.5", numerically, part by part. */
export function versionAtLeast(v: string, min: string): boolean {
  const a = v.split(".").map((x) => parseInt(x, 10) || 0);
  const b = min.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return true;
}

/** CFBundleShortVersionString from an Info.plist's XML. */
export function plistVersion(xml: string): string | null {
  const m = /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/.exec(xml);
  return m ? m[1].trim() : null;
}

/** True once a limit has reset and Ephedrine hasn't fetched the new numbers yet. */
export function hasReset(u: Usage, now: Date): boolean {
  return u.resetsAt !== null && Date.parse(u.resetsAt) <= now.getTime();
}

export type Pace = { elapsed: number; nowText: string; runsOutAt: Date | null };

/**
 * Where "now" sits in a limit's window, and when it runs out at this rate.
 * The same rules as Ephedrine's own bars (usagePace in EphedrineCore).
 */
export function usagePace(u: Usage, now: Date): Pace | null {
  if (!u.windowSeconds || !u.resetsAt) return null;
  const reset = Date.parse(u.resetsAt);
  const left = (reset - now.getTime()) / 1000;
  if (!(left > 0) || left > u.windowSeconds + 300) return null;
  const done = Math.max(0, u.windowSeconds - left);
  const elapsed = Math.min(1, done / u.windowSeconds);
  let nowText: string;
  if (u.windowSeconds >= 86400) {
    const days = Math.floor(u.windowSeconds / 86400);
    nowText = `Day ${Math.min(days, Math.floor(done / 86400) + 1)} of ${days}`;
  } else {
    const mins = Math.floor(done / 60);
    const h = Math.floor(mins / 60);
    nowText = `${h > 0 ? `${h} hr ` : ""}${mins % 60} min into ${
      u.windowSeconds < 3600 ? `${Math.floor(u.windowSeconds / 60)} min` : `${Math.floor(u.windowSeconds / 3600)} hr`
    }`;
  }
  let runsOutAt: Date | null = null;
  if (u.percent > 0 && u.percent < 100 && elapsed >= 0.05) {
    const at = now.getTime() + ((100 - u.percent) / (u.percent / done)) * 1000;
    if (at < reset) runsOutAt = new Date(at);
  }
  return { elapsed, nowText, runsOutAt };
}

/** "3:35 AM" today, "Sun 12:32 PM" on another day. */
export function clock(d: Date, now: Date): string {
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return time;
  // A weekday alone would read as this week.
  if (d.getTime() - now.getTime() > 6 * 86_400_000) {
    return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`;
  }
  return `${d.toLocaleDateString("en-US", { weekday: "short" })} ${time}`;
}

/** What an agent is waiting for: "Asked you something". A newer Ephedrine may know kinds this doesn't. */
export function waitingFor(kind: string): string {
  if (kind === "question") return "Asked you something";
  if (kind === "limit") return "Usage limit reset, press Enter there to go on";
  if (kind === "permission") return "Wants your permission";
  return "Needs you";
}

/** "just now", "5 min", "2 hr 5 min": how long ago something began. */
export function since(iso: string, now: Date): string {
  const mins = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (!(mins >= 1)) return "just now";
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} hr${mins % 60 ? ` ${mins % 60} min` : ""}`;
}

/** Something you can do from a row of Ephedrine Status. */
export type RowAction =
  "settings" | "stay60" | "stay30" | "stayOn" | "add30" | "add60" | "endStay" | "away" | "keepAwake";

/** I'm Leaving ends as soon as you touch the Mac, and with Stay Awake on the Mac doesn't sleep after it. */
export function leavingText(stayAwake: StayAwake | null): string {
  return stayAwake
    ? "Pauses apps and turns the screen off"
    : "Pauses apps, screen off, then sleeps when agents are done";
}

/**
 * The Coding agents row: "2 working", or "2 active" when one asked you something,
 * since that one still counts for a while. Null when Ephedrine sees one
 * working without a session to count, so the row doesn't call it idle.
 */
export function agentsText(
  s: Pick<Status, "workingSessions" | "waiting" | "keepingAwake" | "stayAwake">,
): string | null {
  if (s.workingSessions) return `${s.workingSessions} ${s.waiting.length ? "active" : "working"}`;
  return s.keepingAwake && !s.stayAwake ? null : "Idle";
}

/** Whether Ephedrine's Stay Awake is the one just asked for (0: until turned off), and not an older one. */
export function isStay(stayAwake: StayAwake | null, minutes: number, askedAt: Date): boolean {
  if (minutes === 0) return stayAwake?.indefinite === true;
  if (!stayAwake?.until) return false;
  const late = Date.parse(stayAwake.until) - askedAt.getTime() - minutes * 60_000;
  return late > -2000 && late < 10_000; // whole seconds, and Ephedrine may have to start first
}

/** Ephedrine's headline, with a Stay Awake countdown that is right now and not when it last wrote. */
export function headlineText(s: Pick<Status, "headline" | "stayAwake">, now: Date): string {
  if (!s.stayAwake?.until || !/^Awake for .* more$/.test(s.headline)) return s.headline;
  const secs = Math.max(0, Math.round((Date.parse(s.stayAwake.until) - now.getTime()) / 1000));
  const left = secs >= 60 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : `${secs}s`;
  return `Awake for ${left} more`;
}

/**
 * Whether what was asked for happened, and what to say. Only a status that shows
 * it counts: an older timer still running is not the new one.
 */
export function outcome<S extends Pick<Status, "keepingAwake" | "headline">>(
  after: S | null,
  worked: (s: S) => boolean,
  done: (s: S) => string,
): { ok: boolean; text: string } {
  if (after && worked(after)) return { ok: true, text: done(after) };
  // At the battery limit, or too hot, Ephedrine keeps nothing awake: its headline says why.
  const stopped = after && !after.keepingAwake && after.headline.includes("letting the Mac sleep");
  return { ok: false, text: stopped ? after.headline : "Ephedrine didn't answer, so check its menu" };
}

export function leavingDone(after: Pick<Status, "stayAwake">): string {
  return after.stayAwake ? "Apps paused, screen off" : "Apps paused, screen off. The Mac sleeps when agents are done";
}

/**
 * A row's actions, in order. Return and a double click run the first, so it has to
 * be what the row is about: rows that only tell you something open Settings, and
 * I'm Leaving (pauses apps, screen off) is first on its own row and nowhere else.
 */
export function rowActions(row: "info" | "stay" | "leaving", stayAwake: StayAwake | null): RowAction[] {
  // "Until turned off" has no end to add time to.
  const stay: RowAction[] = !stayAwake
    ? ["stay60", "stay30", "stayOn"]
    : stayAwake.indefinite
      ? ["stay60", "stay30", "endStay"]
      : ["add30", "add60", "endStay"];
  if (row === "leaving") return ["away", ...stay, "keepAwake", "settings"];
  if (row === "stay" && stayAwake?.indefinite) return ["endStay", "stay60", "stay30", "away", "keepAwake", "settings"];
  if (row === "stay") return [...stay, "away", "keepAwake", "settings"];
  return ["settings", ...stay, "away", "keepAwake"];
}
