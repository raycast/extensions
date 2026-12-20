// Decides when the background check tells the user something. Called about once a minute per machine. Pure.
import type { Level } from "../charts/theme";
import type { Track } from "../core/history";
import type { Earlier, Problem, Subject } from "./problems";

/** What the user can turn off. "machine" is a machine that cannot be read. */
export type Topic = Exclude<Subject, "gpu"> | "machine" | "bluetooth" | "website";

type Seen = {
  /** Checks in a row that found it. */
  count: number;
  /** The last check that found it. */
  at: number;
  /** The worst level the user was told about. */
  told?: Exclude<Level, "normal">;
};
export type WatchState = {
  at: number;
  seen: Partial<Record<Subject, Seen>>;
  /** When each topic was last in an alert. */
  toldAt: Partial<Record<Topic, number>>;
  /** Checks in a row that could not read the machine. */
  misses: number;
  away?: boolean;
};
export type Alert = { topic: Topic; level: Level; title: string; detail: string };

/** After an alert, the same topic stays quiet this long, unless it gets worse. */
export const QUIET_MS = 60 * 60_000;
/** A problem has to be gone this long before it can count as a new one. */
export const CLEAR_MS = 10 * 60_000;
/** A longer break means this Mac slept, so checks before and after it say nothing about each other. */
const BREAK_MS = 5 * 60_000;
const MISSES = 3;
/** These come and go, so one check is not enough. */
const FLEETING = new Set<Subject>(["cpu", "memory", "temperature"]);

export type Check = {
  now: number;
  /** "this Mac" or the machine's name. */
  name: string;
  /** What is wrong, or why the machine could not be read. */
  found: { problems: Problem[] } | { failure: { title: string; advice: string } };
  /** Checks in a row that a fleeting problem has to last. */
  confirm: number;
  topics: Set<Topic>;
};

/** Checks in a row. A minute's average that is high twice is load. A remote reading covers only a second, so it takes three. */
export const CONFIRM = { local: 2, remote: 3 };

/** What has lasted long enough to tell the user, for a screen that shows the last check. */
export const confirmed = (problems: Problem[], state: WatchState | undefined, confirm: number): Problem[] =>
  problems.filter((p) => !FLEETING.has(p.subject) || (state?.seen[p.subject]?.count ?? 0) >= confirm);

/** How long a check's findings stand in for a screen's own readings. Checks run every minute. */
export const EARLIER_MS = 2 * 60_000;

/**
 * The figures from the last check, for the problems it found in enough checks in a row to tell the user about, so a
 * screen that has just opened agrees with the alert. Nothing when the check is off or the Mac slept.
 */
export function earlier(
  reading: Partial<Record<Track, number>>,
  state: WatchState | undefined,
  confirm: number,
  now: number,
): Earlier | undefined {
  if (!state || now - state.at > EARLIER_MS) return undefined;
  const lasted = (s: Subject) => (state.seen[s]?.count ?? 0) >= confirm;
  const out: Earlier = {
    ...(lasted("cpu") && { cpu: reading.cpu }),
    ...(lasted("temperature") && { cpuTemp: reading.cpuTemp }),
    ...(lasted("memory") && { memory: reading.memory }),
  };
  return Object.values(out).some((v) => v !== undefined) ? out : undefined;
}

export const newWatch = (): WatchState => ({ at: 0, seen: {}, toldAt: {}, misses: 0 });

export function watch(before: WatchState | undefined, c: Check): { state: WatchState; alerts: Alert[] } {
  const old = before ?? newWatch();
  const rested = c.now - old.at > BREAK_MS;
  const state: WatchState = { at: c.now, seen: {}, toldAt: { ...old.toldAt }, misses: 0 };
  const alerts: Alert[] = [];
  const tell = (a: Alert) => {
    state.toldAt[a.topic] = c.now;
    alerts.push(a);
  };

  if ("failure" in c.found) {
    state.seen = old.seen;
    state.misses = (rested ? 0 : old.misses) + 1;
    state.away = old.away;
    if (state.misses >= MISSES && !old.away && c.topics.has("machine")) {
      state.away = true;
      tell({ topic: "machine", level: "high", title: `Cannot read ${c.name}`, detail: failureText(c.found.failure) });
    }
    return { state, alerts };
  }
  if (old.away && c.topics.has("machine"))
    tell({ topic: "machine", level: "normal", title: `${c.name} is back`, detail: "It can be read again." });

  const problems = c.found.problems;
  for (const p of problems) {
    if (p.subject === "gpu") continue;
    const was = old.seen[p.subject];
    const seen: Seen = { count: (rested || !was ? 0 : was.count) + 1, at: c.now, told: was?.told };
    state.seen[p.subject] = seen;
    if (!c.topics.has(p.subject)) continue;
    if (FLEETING.has(p.subject) && seen.count < c.confirm) continue;
    const worse = seen.told === "high" && p.level === "critical";
    const quiet = c.now - (old.toldAt[p.subject] ?? -Infinity) < QUIET_MS;
    if (!worse && (seen.told || quiet)) continue;
    seen.told = p.level;
    tell({ topic: p.subject, level: p.level, title: `${p.title} on ${c.name}`, detail: p.detail });
  }
  // Gone for now. Forgotten only after a while, so a value that hovers at its limit is told once.
  for (const [subject, was] of Object.entries(old.seen) as [Subject, Seen][])
    if (!state.seen[subject] && c.now - was.at < CLEAR_MS) state.seen[subject] = { ...was, count: 0 };
  return { state, alerts };
}

const failureText = (f: { title: string; advice: string }) => `${f.title}. ${f.advice}`;
