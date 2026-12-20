import fs from "node:fs";
import path from "node:path";
import type { HistoryEntry } from "./history.js";
import { SETTLED_FILE, isLiveSpec } from "./jobs/files.js";
import type { LivePhase } from "./download-session.js";
import { canPause } from "./jobs/client.js";
import { JobLists, ListedJob, countsLine, countsOf, pauseAllTargets, stopTitleFor } from "./jobs/queue-view.js";
import { runningRow } from "./jobs/use-running-jobs.js";
import { hostOf } from "./kinds.js";

// What Menu Bar Downloads shows, from the job lists and the history: the text next to its icon, the tooltip, and the
// menu. No I/O here but `nothingOnDisk`'s look at one folder, so all of it is tested; menu-bar.tsx reads and paints.

/**
 * True when the jobs folder holds nothing to show and nothing to settle: every job folder in it is settled, and every
 * batch has had its notification. A background run then renders at once and does nothing else, which is what it does
 * every ten seconds while nothing downloads. Anything it cannot tell (a folder that cannot be read, a job folder
 * still being made) is something to look at.
 */
export function nothingOnDisk(root: string): boolean {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
  return entries.every((e) => {
    if (!e.isDirectory()) return true;
    const dir = path.join(root, e.name);
    return fs.existsSync(path.join(dir, e.name.startsWith(BATCH_PREFIX) ? "notified" : SETTLED_FILE));
  });
}
/** The batch folders' prefix in the jobs root (see batch-notify.ts); their `notified` mark says they were told. */
const BATCH_PREFIX = "batch-";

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
      blocked: listed.snapshot.queue?.state === "paused" && listed.snapshot.queue.reason === "blocked",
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
