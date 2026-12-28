import fs from "node:fs";
import path from "node:path";
import type { DownloadSnapshot, QueueSnapshot } from "../download-session.js";
import { plural } from "../format.js";
import {
  Job,
  Liveness,
  NOT_PAUSED_MESSAGE,
  RivalState,
  canPause,
  jobLiveness,
  jobSnapshot,
  listJobs,
  queueOverlay,
} from "./client.js";
import {
  JobReservation,
  JobSpec,
  MarkerFile,
  PausedMarker,
  QUEUED_FILE,
  TranscriptJobSpec,
  VideoJobSpec,
  isLiveSpec,
  readJson,
} from "./files.js";

// How the views show the queue: the words for a waiting or paused job, the lists Download History groups them in,
// and the decisions its actions make. No Raycast here, so all of it is tested; the views only paint it.

/** What a waiting or paused job's status says: `Queued · 2 ahead`, `Queued · next`, `Paused · 61%`, `Paused`. */
export function queueText(q: QueueSnapshot, s?: DownloadSnapshot): string {
  if (q.state === "queued") return q.ahead > 0 ? `Queued · ${q.ahead} ahead` : "Queued · next";
  if (q.reason === "blocked") return "Paused · the site is refusing downloads";
  if (q.reason === "interrupted") return "Paused · the connection was lost";
  // How far its runs got. A job that never ran has no progress, and says only that it is paused.
  if (s?.percent !== undefined && s.stage !== "process" && s.stage !== "prepare") {
    return `Paused · ${Math.floor(s.percent)}%`;
  }
  if (s && s.items > 0) return `Paused · ${plural(s.items, s.kind === "gallery" ? "file" : "video")}`;
  return "Paused";
}

/**
 * A waiting or paused job's snapshot as a view shows it: no speed and no time left, which are the last run's and would
 * read as if it were still downloading. Any other snapshot is returned as it is.
 */
export function stillSnapshot(s: DownloadSnapshot): DownloadSnapshot {
  if (!s.queue || (s.speed === undefined && s.eta === undefined)) return s;
  return { ...s, speed: undefined, eta: undefined };
}

/** A job of one of the three lists, with its snapshot as the views show it (its place in the queue overlaid). */
export type ListedJob = { job: Job; liveness: Liveness; snapshot: DownloadSnapshot };
export type JobLists = { running: ListedJob[]; queued: ListedJob[]; paused: ListedJob[] };
export type JobCounts = { running: number; queued: number; paused: number };

/** A job is queued for this long before a view lists it as waiting (see `listJobsForView`). */
export const QUEUED_SHOW_AFTER_MS = 1000;

/** How long ago the job was queued, from its `queued` marker; undefined without one. */
function queuedAge(dir: string, now: number): number | undefined {
  const marker = readJson<MarkerFile>(path.join(dir, QUEUED_FILE));
  if (marker && typeof marker.at === "number") return now - marker.at;
  try {
    return now - fs.statSync(path.join(dir, QUEUED_FILE)).mtimeMs;
  } catch {
    return undefined;
  }
}

const byCreation = (a: ListedJob, b: ListedJob) =>
  a.job.spec.createdAt - b.job.spec.createdAt || (a.job.spec.runId < b.job.spec.runId ? -1 : 1);

/**
 * The running, waiting and paused jobs, each list oldest first, with their snapshots overlaid. A job queued less than
 * `freshMs` ago is left out for now: every start queues its job and starts it in the same call when a slot is free,
 * and a poll that caught it in between would show a download that starts at once as `Queued` for a moment. One that
 * really waits shows on the next poll. A job the view listed already (`shown`, by runId: a paused job just resumed)
 * is listed at once. `queuedAgeOf` is for tests.
 */
export function listJobsForView(
  checked: { job: Job; liveness: Liveness }[],
  o: {
    now?: number;
    freshMs?: number;
    shown?: ReadonlySet<string>;
    queuedAgeOf?: (job: Job) => number | undefined;
  } = {},
): JobLists {
  const now = o.now ?? Date.now();
  const freshMs = o.freshMs ?? QUEUED_SHOW_AFTER_MS;
  const ageOf = o.queuedAgeOf ?? ((job: Job) => queuedAge(job.dir, now));
  const lists: JobLists = { running: [], queued: [], paused: [] };
  for (const { job, liveness } of checked) {
    if (liveness !== "running" && liveness !== "queued" && liveness !== "paused") continue;
    if (liveness === "queued" && !o.shown?.has(job.spec.runId)) {
      const age = ageOf(job);
      if (age !== undefined && age < freshMs) continue;
    }
    const queue = queueOverlay(job, liveness, checked);
    const snapshot = queue ? { ...jobSnapshot(job), queue } : jobSnapshot(job);
    lists[liveness].push({ job, liveness, snapshot });
  }
  lists.running.sort(byCreation);
  lists.queued.sort(byCreation);
  lists.paused.sort(byCreation);
  return lists;
}

export function countsOf(lists: JobLists): JobCounts {
  return { running: lists.running.length, queued: lists.queued.length, paused: lists.paused.length };
}

/**
 * Whether a poll that found `next` after `prev` changes what the view shows. `count` looks at the three numbers only,
 * so a view that shows how many downloads there are does not render again every second while one runs; `full` also
 * follows each job's state, place in the queue and progress.
 */
export function listsChanged(prev: JobLists, next: JobLists, mode: "full" | "count"): boolean {
  if (mode === "count") {
    const a = countsOf(prev);
    const b = countsOf(next);
    return a.running !== b.running || a.queued !== b.queued || a.paused !== b.paused;
  }
  const fingerprint = (lists: JobLists) =>
    JSON.stringify(
      (["running", "queued", "paused"] as const).map((key) =>
        lists[key].map((j) => [j.job.dir, j.liveness, j.job.paused?.reason, j.snapshot]),
      ),
    );
  return fingerprint(prev) !== fingerprint(next);
}

/** The runIds of every listed job. */
export function listedIds(lists: JobLists): Set<string> {
  return new Set([...lists.running, ...lists.queued, ...lists.paused].map((j) => j.job.spec.runId));
}

/** The jobs listed before that are listed no more: they ended (or were removed), and are settled now. */
export function endedSince(prev: JobLists, next: JobLists): boolean {
  const now = new Set([...next.running, ...next.queued, ...next.paused].map((j) => j.job.spec.runId));
  return [...prev.running, ...prev.queued, ...prev.paused].some((j) => !now.has(j.job.spec.runId));
}

/** The Download form's line about the downloads in the background: `2 downloading · 3 queued · 1 paused`. */
export function countsLine(c: JobCounts): string | undefined {
  const parts = [
    c.running > 0 ? `${c.running} downloading` : undefined,
    c.queued > 0 ? `${c.queued} queued` : undefined,
    c.paused > 0 ? `${c.paused} paused` : undefined,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/** The actions a download's own view offers for its place in the queue, from the snapshot it shows. */
export type ViewQueueActions = { pause: boolean; resume: boolean; startNow: boolean; stopTitle: string };

export function viewQueueActions(s: DownloadSnapshot): ViewQueueActions {
  const none = { pause: false, resume: false, startNow: false, stopTitle: "Stop Download" };
  // A recording keeps its own stops and is never paused.
  if (s.status !== "running" || s.live) return none;
  if (s.queue?.state === "queued")
    return { pause: true, resume: false, startNow: true, stopTitle: "Remove from Queue" };
  if (s.queue?.state === "paused") return { ...none, resume: true };
  // Running: only a video, a gallery or a direct file goes on from what is on disk (see `isPausableSpec`).
  return { ...none, pause: s.kind === "video" || s.kind === "audio" || s.kind === "gallery" || s.kind === "file" };
}

/** What Stop says for a job in this state: a waiting job is only taken out of the queue. */
export function stopTitleFor(liveness: Liveness): string {
  return liveness === "queued" ? "Remove from Queue" : "Stop Download";
}

/** The jobs Pause All Downloads pauses: the waiting ones first, so none starts in a slot a pause frees, then the rest. */
export function pauseAllTargets(lists: JobLists): ListedJob[] {
  return [...lists.queued, ...lists.running].filter((j) => canPause(j.job, j.liveness));
}

/** How many rounds Pause All looks again for a download that started while it paused the others. */
const PAUSE_ALL_ROUNDS = 4;

/**
 * Pause All Downloads, from the jobs folder as it is now rather than from a list drawn a moment ago: a job queued since,
 * or queued under QUEUED_SHOW_AFTER_MS ago (which no list shows yet), is paused too. The waiting ones first, one by
 * one, so that none starts in a slot a pause frees; then the running ones at once. Then it looks again: a job may have
 * started meanwhile (a pump that had claimed it before its pause), or been queued; it is paused as well. Each job is
 * tried once. `pause` is `pauseJob` (and says "finished" for one that ended first); `skip` leaves out a job another
 * pause is already pausing. `onStart` runs once, when there is something to pause.
 */
export async function pauseEverything(
  root: string,
  o: {
    pause: (dir: string) => Promise<"paused" | "finished">;
    skip?: (dir: string) => boolean;
    onStart?: () => void | Promise<void>;
  },
): Promise<{ paused: number; failed: number; tried: number }> {
  const tried = new Set<string>();
  let paused = 0;
  let failed = 0;
  let started = false;
  const pauseOne = async (dir: string) => {
    tried.add(dir);
    try {
      if ((await o.pause(dir)) === "paused") paused++;
    } catch {
      failed++;
    }
  };
  for (let round = 0; round < PAUSE_ALL_ROUNDS; round++) {
    const checked = await Promise.all(listJobs(root).map(async (job) => ({ job, liveness: await jobLiveness(job) })));
    const targets = checked.filter((j) => canPause(j.job, j.liveness) && !tried.has(j.job.dir) && !o.skip?.(j.job.dir));
    if (targets.length === 0) break;
    if (!started) {
      started = true;
      await o.onStart?.();
    }
    for (const j of targets.filter((t) => t.liveness === "queued")) await pauseOne(j.job.dir);
    await Promise.all(targets.filter((t) => t.liveness !== "queued").map((t) => pauseOne(t.job.dir)));
  }
  return { paused, failed, tried: tried.size };
}

/**
 * Resume Download and Resume All Downloads: the downloads that finished while no command was open are settled once,
 * before the first resume the YouTube cooldown judges (`gated`), so that a block one of them ended with has started
 * its cooldown before that resume is judged by it. Each job is resumed in turn (`resumeOne` says why one was not); a
 * job no cooldown judges is resumed without waiting for the settle, which then comes after (the menu bar may be
 * unloaded at any moment, and the resume is what the person asked for). `gated` defaults to every job: settled first.
 * `settle` is `settleOnStart`.
 */
export async function resumeInTurn<T>(
  jobs: T[],
  o: {
    settle: () => Promise<void>;
    resumeOne: (job: T) => Promise<{ title: string; message: string } | undefined>;
    gated?: (job: T) => boolean;
  },
): Promise<{ resumed: number; refused: { title: string; message: string }[] }> {
  let settled = false;
  const settleOnce = async () => {
    if (settled) return;
    settled = true;
    await o.settle();
  };
  let resumed = 0;
  const refused: { title: string; message: string }[] = [];
  for (const job of jobs) {
    if (o.gated?.(job) ?? true) await settleOnce();
    const why = await o.resumeOne(job);
    if (why) refused.push(why);
    else resumed++;
  }
  await settleOnce();
  return { resumed, refused };
}

/** What a resume says when the job is still paused after it: another resume holds it, or one was cut short. */
export const STILL_PAUSED = {
  title: "Couldn't Resume Download",
  message: "It is still paused. Try again in a moment.",
};

/**
 * Resume one job (`resume` is `resumeJob`). One that is not paused any more when the resume comes was resumed by
 * another command, which is as good: undefined (resumed) when it now waits, runs or has ended. One that still reads as
 * paused is held by a resume under way, or by one cut short (its claim is taken over once stale): STILL_PAUSED.
 * Any other error is thrown.
 */
export async function resumeOrRaced(
  resume: () => Promise<void>,
  liveness: () => Promise<Liveness>,
): Promise<{ title: string; message: string } | undefined> {
  try {
    await resume();
    return undefined;
  } catch (error) {
    if (!(error instanceof Error && error.message === NOT_PAUSED_MESSAGE)) throw error;
  }
  const now = await liveness();
  return now === "queued" || now === "running" || now === "finished" ? undefined : STILL_PAUSED;
}

/** A resume's verdict: go ahead, or the reason it is refused (in the cooldown's own words). */
export type ResumeVerdict = { ok: true } | { ok: false; title: string; message: string };

/**
 * Whether a paused job may be resumed now. A YouTube video waits out a cooldown that runs (the block it answers is the
 * site's, and another request now would only prolong it); the hour's budget is not checked again, since it is the same
 * download that was counted when it was queued. `checkCooldown` is `checkYouTubeCooldown`, given here so this stays
 * testable without Raycast.
 */
export async function resumeVerdict(
  spec: JobSpec,
  checkCooldown: (o: {
    url: string;
    cookiesFromBrowser?: string;
  }) => Promise<{ blocked: false } | { blocked: true; title: string; message: string }>,
): Promise<ResumeVerdict> {
  if (!resumeGated(spec)) return { ok: true };
  const check = await checkCooldown({ url: spec.init.url, cookiesFromBrowser: spec.youtube.cookiesFromBrowser });
  return check.blocked ? { ok: false, title: check.title, message: check.message } : { ok: true };
}

/**
 * Whether the YouTube cooldown judges this job's resume (see `resumeVerdict`): a YouTube video that is no recording,
 * or a YouTube transcript that may be made on this computer (its audio is a download from the site, as a video's is).
 */
export function resumeGated(
  spec: JobSpec,
): spec is (VideoJobSpec | TranscriptJobSpec) & { youtube: NonNullable<VideoJobSpec["youtube"]> } {
  if (spec.kind === "transcript") return Boolean(spec.local && spec.youtube);
  if (spec.kind !== "video" || !spec.youtube) return false;
  return !isLiveSpec(spec);
}

/**
 * The reservation a resume holds again (it was counted when the job was queued, and lapsed while it was paused): a
 * video's, or a transcript's that may be made on this computer. Undefined for every other job.
 */
export function resumeReservation(spec: JobSpec): JobReservation | undefined {
  if (spec.kind === "video") return spec.reservation;
  if (spec.kind === "transcript" && spec.local) return spec.reservation;
  return undefined;
}

/** What Resume All Downloads says: how many were resumed, how many were not and why (the first reason). */
export function resumeAllText(
  resumed: number,
  refused: { title: string; message: string }[],
): { ok: boolean; title: string; message?: string } {
  if (refused.length === 0) return { ok: true, title: `Resumed ${plural(resumed, "Download")}` };
  const why = `${refused[0].title}: ${refused[0].message}`;
  const notResumed = `${refused.length} not resumed. ${why}`;
  if (resumed === 0) return { ok: false, title: "Downloads Not Resumed", message: why };
  return { ok: true, title: `Resumed ${plural(resumed, "Download")}`, message: notResumed };
}

/** What Pause All Downloads says once every pause has answered. */
export function pauseAllText(paused: number, failed: number): { ok: boolean; title: string; message?: string } {
  if (failed === 0) return { ok: true, title: `Paused ${plural(paused, "Download")}` };
  if (paused === 0) return { ok: false, title: "Downloads Not Paused", message: `${failed} couldn't be paused.` };
  return { ok: true, title: `Paused ${plural(paused, "Download")}`, message: `${failed} couldn't be paused.` };
}

/** A start refused because the same download runs, waits or is paused already: the toast's words. */
export function alreadyText(state: RivalState): { title: string; message: string } {
  switch (state) {
    case "queued":
      return {
        title: "Already in the Queue",
        message: "This download waits in the queue. See it in Download History.",
      };
    case "paused":
      return { title: "Download Paused", message: "This download is paused. Resume it in Download History." };
    default:
      return { title: "Already Downloading", message: "This download is still running. See it in Download History." };
  }
}

/** The same refusal as an AI tool says it. */
export function alreadyToolText(state: RivalState): string {
  switch (state) {
    case "queued":
      return "This download is already in the queue. It will appear in Download History when it finishes.";
    case "paused":
      return "This download is paused. Resume it in Download History.";
    default:
      return "This download is already running. It will appear in Download History when it finishes.";
  }
}

/** What an AI tool returns when the person paused the download it waited for. */
export const PAUSED_TOOL_TEXT =
  "The user paused this download. It is not finished: they can resume it in Download History.";

/**
 * What an AI tool returns when the download it waited for was held because its site is refusing downloads: nobody
 * paused it, and saying so would be untrue. No way around the block is suggested.
 */
export const BLOCKED_TOOL_TEXT =
  "The site is refusing downloads for now, so this download is held in Download History and is not finished. It can be resumed there later.";

/** What an AI tool returns when the download it waited for paused itself after its connection stayed lost. */
export const INTERRUPTED_TOOL_TEXT =
  "The connection was lost, so this download is paused in Download History and is not finished. It can be resumed there.";

/** The tool's answer for a pause with this reason (`PausedJobError.reason`). */
export function pausedToolText(reason?: PausedMarker["reason"]): string {
  if (reason === "interrupted") return INTERRUPTED_TOOL_TEXT;
  return reason === "blocked" ? BLOCKED_TOOL_TEXT : PAUSED_TOOL_TEXT;
}

/**
 * A toast's end for a pause with this reason: the person's own pause is no failure; a site's block is, and so is a
 * connection that stayed lost (nobody paused it).
 */
export function pausedToastText(reason?: PausedMarker["reason"]): { ok: boolean; title: string; message: string } {
  if (reason === "interrupted") {
    return { ok: false, title: "Download Paused", message: "The connection was lost. Resume it in Download History." };
  }
  if (reason === "blocked") {
    return {
      ok: false,
      title: "Site Refusing Downloads",
      message: "The download is held in Download History. Resume it there later.",
    };
  }
  return { ok: true, title: "Paused", message: "Resume it in Download History." };
}

/** A toast's title while its job waits or is paused, or undefined while it runs. */
export function queueToastTitle(s: DownloadSnapshot): string | undefined {
  return s.queue ? queueText(s.queue, s) : undefined;
}
