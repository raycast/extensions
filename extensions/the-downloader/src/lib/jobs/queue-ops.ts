import { errorText } from "../format.js";
import { checkYouTubeCooldown, renewReservation } from "../rate-limit.js";
import {
  Job,
  jobLiveness,
  listJobs,
  pauseJob,
  queueOverlay,
  readJob,
  resumeJob,
  startQueuedNow,
  waitsForSameList,
} from "./client.js";
import { jobEnv, settleOnStart } from "./env.js";
import { queueText, resumeGated, resumeInTurn, resumeOrRaced, resumeReservation, resumeVerdict } from "./queue-view.js";

// Pause Download, Resume Download and Start Now as operations that end in words: Download History and a download's
// view say them in a toast, the menu bar in a HUD. The words are the same everywhere.

/** How an operation ended: `ok` is a success style, `message` the toast's second line. */
export type Said = { ok: boolean; title: string; message?: string };

/** Pause one download (see `pauseJob`). Never throws. */
export async function pauseOutcome(dir: string): Promise<Said> {
  try {
    const said = await pauseJob(dir);
    return said === "paused"
      ? { ok: true, title: "Download Paused", message: "Its partial files are kept for the resume." }
      : { ok: true, title: "Download Ended", message: "It ended before it could be paused." };
  } catch (error) {
    // NotPausableError's own words: "This download can't be paused."
    return { ok: false, title: "Couldn't Pause Download", message: errorText(error) };
  }
}

/**
 * Queue a paused job again once the YouTube cooldown allows it: its reservation is held again first (it was counted
 * when it was queued, and is counted once, at its real end), then the job resumed. A resume that another command won
 * is taken as done, one that finds the job still held is not (see `resumeOrRaced`). Undefined when resumed, or why not.
 */
export async function resumeOne(
  job: Job,
  // The cooldown, the renewal and the resume itself, replaceable in tests.
  deps: {
    checkCooldown?: typeof checkYouTubeCooldown;
    renew?: typeof renewReservation;
    resume?: (dir: string) => Promise<void>;
  } = {},
): Promise<{ title: string; message: string } | undefined> {
  const verdict = await resumeVerdict(job.spec, deps.checkCooldown ?? checkYouTubeCooldown);
  if (!verdict.ok) return { title: verdict.title, message: verdict.message };
  const reservation = resumeReservation(job.spec);
  if (reservation) await (deps.renew ?? renewReservation)(reservation).catch(() => undefined);
  return resumeOrRaced(
    () => (deps.resume ?? ((dir: string) => resumeJob(jobEnv(), dir)))(job.dir),
    async () => {
      const now = readJob(job.dir);
      return now ? jobLiveness(now) : "finished";
    },
  );
}

/** Where a job stands right after a resume: its place in the queue when it waits, nothing when it runs. */
async function placeAfterResume(dir: string): Promise<string | undefined> {
  const job = readJob(dir);
  if (!job) return undefined;
  const liveness = await jobLiveness(job);
  if (liveness !== "queued") return undefined;
  const all = await Promise.all(
    listJobs(jobEnv().jobsRoot).map(async (other) => ({ job: other, liveness: await jobLiveness(other) })),
  );
  const queue = queueOverlay(job, liveness, all);
  return queue ? queueText(queue) : undefined;
}

/** Resume one paused download, as Resume Download does. Never throws. */
export async function resumeOutcome(dir: string): Promise<Said> {
  try {
    const job = readJob(dir);
    if (!job) throw new Error("This download is gone.");
    // Settled first when the YouTube cooldown judges it: a block that ended a download a moment ago starts its
    // cooldown before this resume is judged. Any other job is resumed at once and settled after (see `resumeInTurn`).
    // Not as a look at the batches: this action is also in a download's own view, which shows one download, so a
    // batch found over here gets its notification (Download History's own settle marks what it lists as seen).
    const said = await resumeInTurn([job], {
      settle: () => settleOnStart(),
      resumeOne,
      gated: (j) => resumeGated(j.spec),
    });
    const refused = said.refused[0];
    if (refused) return { ok: false, title: refused.title, message: refused.message };
    return { ok: true, title: "Download Resumed", message: await placeAfterResume(dir).catch(() => undefined) };
  } catch (error) {
    return { ok: false, title: "Couldn't Resume Download", message: errorText(error) };
  }
}

/** Start a waiting download now, past the cap, as Start Now does. Never throws. */
export async function startNowOutcome(dir: string): Promise<Said> {
  try {
    if (await startQueuedNow(dir)) return { ok: true, title: "Download Started" };
    // No longer waiting: a pump started it a moment ago, or it was paused or stopped meanwhile.
    const job = readJob(dir);
    const liveness = job ? await jobLiveness(job) : "finished";
    if (liveness === "running") return { ok: true, title: "Download Started" };
    if (job && liveness === "queued" && (await waitsForSameList(job))) {
      return {
        ok: false,
        title: "Waiting for Another Download",
        message: "Other items of the same link are downloading. This starts right after them.",
      };
    }
    return {
      ok: false,
      title: "Couldn't Start Download",
      message:
        liveness === "paused"
          ? "It is paused. Resume it instead."
          : liveness === "finished"
            ? "It is no longer in the queue."
            : "Its download could not be started.",
    };
  } catch (error) {
    return { ok: false, title: "Couldn't Start Download", message: errorText(error) };
  }
}
