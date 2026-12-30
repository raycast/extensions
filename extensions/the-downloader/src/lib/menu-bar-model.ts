import path from "node:path";
import type { HistoryEntry } from "./history.js";
import { isLiveSpec } from "./jobs/files.js";
import type { LivePhase } from "./download-session.js";
import { canPause } from "./jobs/client.js";
import { JobLists, ListedJob, countsLine, countsOf, pauseAllTargets, stopTitleFor } from "./jobs/queue-view.js";
import { runningRow } from "./jobs/running-row.js";
import { hostOf } from "./host.js";

// What Menu Bar Downloads shows, from the job lists and the history: the text next to its icon, the tooltip, and the
// menu. No I/O, no Raycast and no React here (the helpers it takes from the jobs modules are pure functions; a test
// bundles it to prove nothing reaches Raycast), so all of it is tested; menu-bar.tsx and menu-bar-disk.ts read the
// disk, and menu-bar.tsx paints.

/** Longer titles are cut: a menu is as wide as its widest item, and a video title can be a paragraph. */
export const MENU_TITLE_MAX = 40;
/** How many finished downloads Recent lists. */
export const RECENT_MAX = 5;

/** The items the menu always has, whose titles a download's must not take (identical items break their handlers). */
export const FIXED_TITLES = {
  pauseAll: "Pause All Downloads",
  resumeAll: "Resume All Downloads",
  fastDownload: "Fast Download from Clipboard",
  download: "Download…",
  downloadLinks: "Download Links…",
  history: "Open Download History",
} as const;

/** One line, at most `max` characters, cut with an ellipsis. */
export function shorten(text: string, max: number = MENU_TITLE_MAX): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  return `${line.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

/**
 * The same titles made distinct, in order: a repeat gets ` (2)`, ` (3)`… Raycast runs the wrong handler when two items
 * at one level are identical. `taken` holds titles already used at that level.
 */
export function distinct(titles: string[], taken: Iterable<string> = []): string[] {
  const used = new Set(taken);
  return titles.map((title) => {
    let candidate = title;
    for (let n = 2; used.has(candidate); n++) candidate = `${title} (${n})`;
    used.add(candidate);
    return candidate;
  });
}

/**
 * The text next to the icon: the percentage while exactly one download runs and nothing else waits (`61%`),
 * otherwise how many run or wait (`3`); nothing when idle, when only paused ones are left, or with the progress off.
 */
export function menuBarTitle(lists: JobLists, showProgress: boolean): string | undefined {
  if (!showProgress) return undefined;
  const active = lists.running.length + lists.queued.length;
  if (active === 0) return undefined;
  if (lists.running.length === 1 && lists.queued.length === 0) {
    const s = lists.running[0].snapshot;
    // The same percentage the status line shows: none while it prepares or finishes, and none for a recording.
    if (!s.live && s.percent !== undefined && s.stage !== "process" && s.stage !== "prepare") {
      return `${Math.floor(s.percent)}%`;
    }
  }
  return String(active);
}

/** The tooltip: the Download form's count line (`2 downloading · 3 queued · 1 paused`). */
export function menuBarTooltip(lists: JobLists): string {
  return countsLine(countsOf(lists)) ?? "No downloads";
}

/** Whether the item leaves the menu bar: only when nothing runs, waits or is paused, and the person asked for it. */
export function hidesItem(lists: JobLists, hideWhenIdle: boolean): boolean {
  return hideWhenIdle && countsOf(lists).running + countsOf(lists).queued + countsOf(lists).paused === 0;
}

export type JobActionKind = "resume" | "startNow" | "pause" | "stop" | "stopAndSave" | "cancelWaiting";
export type JobAction = { kind: JobActionKind; title: string };

/**
 * The actions a job's submenu offers, by Download History's rules: Resume Download for a paused one, Start Now for a
 * waiting one, Pause Download where `canPause` allows it, then its stop (Remove from Queue for a waiting one). A
 * recording offers Stop and Save only, which keeps what it recorded; a wait, which has recorded nothing, Cancel
 * Waiting. Discarding a recording needs a confirmation, which stays in Download History; a recording being saved
 * has nothing else to offer.
 */
export function jobActions(listed: ListedJob): JobAction[] {
  const { job, liveness, snapshot } = listed;
  if (snapshot.live || isLiveSpec(job.spec)) {
    const phase: LivePhase = snapshot.live?.phase ?? "recording";
    if (phase === "waiting") return [{ kind: "cancelWaiting", title: "Cancel Waiting" }];
    if (phase === "finishing") return [];
    return [{ kind: "stopAndSave", title: "Stop and Save" }];
  }
  const actions: JobAction[] = [];
  if (liveness === "paused") actions.push({ kind: "resume", title: "Resume Download" });
  if (liveness === "queued") actions.push({ kind: "startNow", title: "Start Now" });
  if (canPause(job, liveness)) actions.push({ kind: "pause", title: "Pause Download" });
  actions.push({ kind: "stop", title: stopTitleFor(liveness) });
  return actions;
}

/** A job's submenu title: its row in Download History on one line (`Talk · Downloading 61% · 2.1 MB/s`). */
export function jobTitle(listed: ListedJob): string {
  const { job, snapshot } = listed;
  const host = hostOf(job.spec.init.url);
  const row = runningRow({ ...snapshot, title: shorten(snapshot.title ?? host) }, host);
  return [row.title, row.subtitle, row.accessory].filter(Boolean).join(" · ");
}

export type MenuJob = {
  key: string;
  dir: string;
  title: string;
  liveness: ListedJob["liveness"];
  /** A paused job its site's block holds, shown with its own icon. */
  blocked: boolean;
  actions: JobAction[];
};
export type MenuRecent = { key: string; title: string; filePath: string; kind: HistoryEntry["kind"] };
export type MenuSection = { title: "Downloading" | "Queued" | "Paused"; jobs: MenuJob[] };

export type MenuModel = {
  /** Undefined: the command returns null and the item leaves the menu bar. */
  item?: { title?: string; tooltip: string };
  sections: MenuSection[];
  pauseAll: boolean;
  resumeAll: boolean;
  recent: MenuRecent[];
};

/** A finished download's title as Download History shows it: its own, its file's name, or its site. */
export function entryTitle(e: HistoryEntry): string {
  if (e.title) return e.title;
  if (e.filePath) return path.basename(e.filePath, path.extname(e.filePath));
  return hostOf(e.url);
}

/** The entries Recent may list, newest first: finished downloads that name a file. Their files are checked after. */
export function recentCandidates(entries: HistoryEntry[]): (HistoryEntry & { filePath: string })[] {
  return entries
    .filter((e): e is HistoryEntry & { filePath: string } => e.status === "done" && !!e.filePath)
    .sort((a, b) => b.finishedAt - a.finishedAt);
}

/** Recent: the first `max` candidates whose file is there (`exists`: true, false, or undefined when not checked). */
export function pickRecent(
  candidates: (HistoryEntry & { filePath: string })[],
  exists: (filePath: string) => boolean | undefined,
  max: number = RECENT_MAX,
): (HistoryEntry & { filePath: string })[] {
  return candidates.filter((e) => exists(e.filePath) === true).slice(0, max);
}

/** Everything the menu bar shows. `recent` is Recent's entries, already checked (see `pickRecent`). */
export function menuModel(input: {
  lists: JobLists;
  recent: (HistoryEntry & { filePath: string })[];
  hideWhenIdle: boolean;
  showProgress: boolean;
}): MenuModel {
  const { lists } = input;
  const all: { section: MenuSection["title"]; listed: ListedJob }[] = [
    ...lists.running.map((listed) => ({ section: "Downloading" as const, listed })),
    ...lists.queued.map((listed) => ({ section: "Queued" as const, listed })),
    ...lists.paused.map((listed) => ({ section: "Paused" as const, listed })),
  ];
  // One level: the sections are only headings, so a job and a recent file may not share a title either.
  const titles = distinct(
    [...all.map(({ listed }) => jobTitle(listed)), ...input.recent.map((e) => shorten(entryTitle(e)))],
    Object.values(FIXED_TITLES),
  );
  const jobs = all.map(({ section, listed }, i) => ({
    section,
    job: {
      key: listed.job.spec.runId,
      dir: listed.job.dir,
      title: titles[i],
      liveness: listed.liveness,
      // Nobody paused it (a site's block, a lost connection): drawn apart from the person's own pauses.
      blocked: listed.snapshot.queue?.state === "paused" && listed.snapshot.queue.reason !== undefined,
      actions: jobActions(listed),
    },
  }));
  const sections = (["Downloading", "Queued", "Paused"] as const)
    .map((title) => ({ title, jobs: jobs.filter((j) => j.section === title).map((j) => j.job) }))
    .filter((s) => s.jobs.length > 0);
  return {
    item: hidesItem(lists, input.hideWhenIdle)
      ? undefined
      : { title: menuBarTitle(lists, input.showProgress), tooltip: menuBarTooltip(lists) },
    sections,
    pauseAll: pauseAllTargets(lists).length > 0,
    resumeAll: lists.paused.length > 0,
    recent: input.recent.map((e, i) => ({
      key: e.id,
      title: titles[all.length + i],
      filePath: e.filePath,
      kind: e.kind,
    })),
  };
}

/** A HUD is one line: the title, and the reason when something did not work (or a short word that matters). */
export function hudText(said: { ok: boolean; title: string; message?: string }, o: { always?: boolean } = {}): string {
  return said.message && (!said.ok || o.always) ? `${said.title} · ${said.message}` : said.title;
}

/**
 * The key that keeps a second click on the same action of the same job from starting another, or undefined for a stop:
 * a stop always goes through (`stopJobSaying` keeps its own double-press guard), also while a pause of the same job
 * waits on a worker that does not answer, as it does in Download History.
 */
export function actionGuardKey(kind: JobActionKind, dir: string): string | undefined {
  switch (kind) {
    case "pause":
    case "resume":
    case "startNow":
      return `${kind}:${dir}`;
    default:
      return undefined;
  }
}

/**
 * A job's process is looked up when its heartbeat is stale, which can take seconds (a Mac that just woke has every
 * heartbeat stale). Not yet known after this long, it is shown as running: the lookup's own answer for a worker it
 * cannot tell, and what Download History shows on its next poll.
 */
export const LIVENESS_BUDGET_MS = 2500;
/** How long the settle a run with the menu open starts with may take before the run goes on without it. */
export const SETTLE_BUDGET_MS = 2500;
/**
 * A background run's whole first read (its settle and the jobs' liveness) ends within this: Raycast ends a background
 * run after a timeout tied to the 10-second interval, and the next run is ten seconds away.
 */
export const BACKGROUND_READ_BUDGET_MS = 4000;

export type FirstReadPlan = {
  /** How long the settle may take before the read goes on without it (it goes on in the background). */
  settleMs: number;
  /** How long the jobs' liveness may take, given how long the read has taken so far. */
  livenessMs: (elapsedMs: number) => number;
  /** Whether a job queued a moment ago (listed a second later) is waited for once and the jobs read again. */
  waitForJustQueued: boolean;
};

/**
 * How a run's first read is paced. A background run has one budget for all of it, and waits for nothing: what it
 * misses, the next run shows. A run with the menu open waits for a job queued a moment ago, so the count is not short.
 */
export function firstReadPlan(background: boolean): FirstReadPlan {
  if (!background) {
    return { settleMs: SETTLE_BUDGET_MS, livenessMs: () => LIVENESS_BUDGET_MS, waitForJustQueued: true };
  }
  return {
    settleMs: BACKGROUND_READ_BUDGET_MS - LIVENESS_BUDGET_MS,
    livenessMs: (elapsed) => Math.max(0, Math.min(LIVENESS_BUDGET_MS, BACKGROUND_READ_BUDGET_MS - elapsed)),
    waitForJustQueued: false,
  };
}
