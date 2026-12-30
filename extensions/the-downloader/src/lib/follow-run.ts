import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { LaunchType, environment, getPreferenceValues, launchCommand } from "@raycast/api";
import { notify } from "../worker/notify.js";
import { forceIpv4, getDenoPath, getffmpegPath, getffprobePath, getytdlPath } from "../utils.js";
import { readBatchSettings } from "./batch-start.js";
import { probeLogin } from "./config.js";
import { freeBytes } from "./destination.js";
import { isYouTube } from "./detect.js";
import { Follow, FollowItem, Listing, buildListingArgs, feedOfApplePodcast, parseListing } from "./follow.js";
import { CheckDeps, JobEnd, checkFollows } from "./follow-check.js";
import { followsRoot, lastBackgroundRun, removeFollow } from "./follow-store.js";
import { describeJobOutcome } from "./job-outcome.js";
import { batchJob, batchTag, queueBatch } from "./jobs/batch-jobs.js";
import { AlreadyRunningError, NewJob, jobLiveness, readJob, resumeJob, startJob, stopJob } from "./jobs/client.js";
import { jobEnv } from "./jobs/env.js";
import { PAUSED_FILE, PausedMarker, jobDir, readJson } from "./jobs/files.js";
import { limitsEnabled } from "./limits.js";
import {
  checkYouTubeCooldown,
  releaseYouTubeHold,
  reserveYouTubeDownload,
  settleYouTubeReservation,
} from "./rate-limit.js";
import { AbortError, errorSummary, orWithLogin } from "./run.js";
import { BlockedAddressError, assertPublicHost, safeFetch } from "./safe-fetch.js";
import { isSiteBlock } from "./site-block.js";
import { siteOf } from "./site.js";
import { runtimeFor } from "./tool-setup.js";
import { sanitizeVideoTitle } from "./video-title.js";
import { extractDumpJson, outputTemplateIn, runForJson } from "./ytdlp.js";

// Following channels as the commands do it: the lists come from yt-dlp, and what is new goes to the same queue as
// Download Links, built from the same preferences.

export const followsDir = () => followsRoot(environment.supportPath);

/** A list of a thousand videos takes yt-dlp about ten seconds, further ones longer. */
const LIST_TIMEOUT_MS = 3 * 60_000;

/** One part of a channel's, playlist's or feed's list. */
export async function fetchListing(
  source: string,
  range: { from: number; to: number },
  signal?: AbortSignal,
): Promise<Listing> {
  const ytdlPath = getytdlPath();
  if (!fs.existsSync(ytdlPath)) throw new Error("yt-dlp is not installed. Open The Downloader to install it.");
  const login = probeLogin(source);
  const cooldown = await checkYouTubeCooldown({ url: source, cookiesFromBrowser: login.cookiesFromBrowser });
  if (cooldown.blocked) throw new Error(cooldown.message);
  const list = (cookiesFromBrowser?: string) =>
    runForJson(
      ytdlPath,
      buildListingArgs({
        url: source,
        ...range,
        forceIpv4,
        denoPath: runtimeFor(source, getDenoPath()),
        cookiesFromBrowser,
      }),
      { signal, timeoutMs: LIST_TIMEOUT_MS },
    );
  try {
    return parseListing(extractDumpJson<unknown>(await orWithLogin(login, list)));
  } catch (error) {
    if (error instanceof AbortError || !(error instanceof Error)) throw error;
    throw new Error(errorSummary(error.message, 300), { cause: error });
  }
}

/** How a queued download ended; undefined while it waits, runs or is paused. */
function jobEnd(runId: string): JobEnd {
  const dir = jobDir(jobEnv().jobsRoot, runId);
  const job = readJob(dir);
  // Its folder stays until its end is written down here (see settle.ts): gone means somebody removed it.
  if (!job) return fs.existsSync(dir) ? undefined : { status: "gone" };
  if (!job.result) return undefined;
  const outcome = describeJobOutcome(job.spec, job.result);
  if (outcome.status === "done") return { status: "done", filePath: outcome.filePath || undefined };
  if (outcome.status === "cancelled") return { status: "cancelled" };
  const said = job.result.outcome.ok ? "" : job.result.outcome.error.message;
  const message = errorSummary(said || (outcome.message ?? outcome.title), 300);
  return { status: "failed", message, blocked: isSiteBlock(said) };
}

/** The tools every followed download needs. */
function missingTool(): string | undefined {
  const tools = [
    ["yt-dlp", getytdlPath()],
    ["ffmpeg", getffmpegPath()],
    ["ffprobe", getffprobePath()],
  ];
  return tools.find(([, file]) => !fs.existsSync(file))?.[0];
}

/** The job for one item of a followed channel: a video of Download Links, saved into the channel's folder. */
export function followJob(
  follow: Follow,
  item: FollowItem,
  o: Omit<Parameters<typeof batchJob>[0], "link" | "tag" | "media">,
): NewJob {
  const settings = { ...o.settings, folder: follow.folder, archiveFor: () => undefined, notify: false };
  const site = siteOf(item.url);
  const job = batchJob({
    link: { url: item.url, site, type: "video" },
    settings,
    media: follow.media,
    rateCheck: o.rateCheck,
    tag: batchTag({ id: follow.id, size: 1, site, settings }),
  });
  if (job.kind === "video" && item.named) {
    const name = sanitizeVideoTitle(item.title).replace(/%/g, "%%");
    job.options = {
      ...job.options,
      outputTemplate: outputTemplateIn(follow.folder, `${name}.%(ext)s`),
      customName: true,
    };
  }
  // The title is known already: the queue shows it instead of the link.
  return { ...job, init: { ...job.init, title: item.title }, ...(item.fresh ? {} : { unlisted: true as const }) };
}

/**
 * Why an item isn't asked for: a feed names whatever addresses it likes, and one on the local network (the router, a
 * service on this computer) is none of a feed's from the internet. A feed that is on the local network itself may.
 */
export async function refusedAddress(
  follow: Pick<Follow, "sources">,
  { url }: Pick<FollowItem, "url">,
): Promise<string | undefined> {
  if (isYouTube(url)) return undefined;
  const refusal = (link: string) =>
    assertPublicHost(link, { action: "download" }).then(
      () => undefined,
      // A name that can't be looked up now is yt-dlp's to report.
      (error: unknown) => (error instanceof BlockedAddressError ? error.message : undefined),
    );
  const refused = await refusal(url);
  return refused && !(await refusal(follow.sources[0])) ? refused : undefined;
}

async function queue(follow: Follow, items: FollowItem[]): ReturnType<CheckDeps["queue"]> {
  const missing = missingTool();
  if (missing) throw new Error(`${missing} is not installed. Open The Downloader to install it.`);
  fs.mkdirSync(follow.folder, { recursive: true });
  const settings = readBatchSettings();
  const env = jobEnv();
  const queued: { id: string; runId: string }[] = [];
  const failures: { id: string; message: string }[] = [];
  let hold: Follow["hold"];
  for (const item of items) {
    const refused = await refusedAddress(follow, item);
    if (refused) {
      failures.push({ id: item.id, message: refused });
      continue;
    }
    const report = await queueBatch([{ url: item.url, site: siteOf(item.url), type: "video" }], {
      build: (_link, rateCheck) => followJob(follow, item, { settings, rateCheck }),
      reserve: (link) =>
        reserveYouTubeDownload({
          url: link.url,
          cookiesFromBrowser: settings.extrasOf(link.url).cookiesFromBrowser,
          count: 1,
        }),
      start: async (job) => {
        try {
          const started = await startJob(env, job);
          queued.push({ id: item.id, runId: started.runId });
          return started;
        } catch (error) {
          // Queued by an earlier look that was ended before it wrote that down.
          if (error instanceof AlreadyRunningError) queued.push({ id: item.id, runId: error.runId });
          throw error;
        }
      },
      giveBack: (reservationId) => settleYouTubeReservation({ reservationId, actualCount: 0 }),
      letGo: (reservationId) => releaseYouTubeHold(reservationId),
    });
    const left = report.leftOut[0];
    if (left && left.error) failures.push({ id: item.id, message: left.error });
    else if (left) {
      hold = left.reason === "YouTube cooldown" ? "cooldown" : "limit";
      break;
    }
  }
  return { queued, failures, hold };
}

/** How long a site that refused is left alone before its waiting downloads go on. */
const BLOCK_REST_MS = 60 * 60_000;

async function resumeBlocked(runIds: string[]): Promise<void> {
  const env = jobEnv();
  for (const runId of runIds) {
    const dir = jobDir(env.jobsRoot, runId);
    const paused = readJson<PausedMarker>(path.join(dir, PAUSED_FILE));
    if (paused?.reason !== "blocked" || Date.now() - paused.at < BLOCK_REST_MS) continue;
    const url = readJob(dir)?.spec.init.url;
    if (!url) continue;
    if (isYouTube(url) && (await checkYouTubeCooldown({ url })).blocked) return;
    await resumeJob(env, dir).catch(() => undefined);
  }
}

/** Take the downloads that haven't started out of the queue. One that runs is finished. */
async function dropWaiting(runIds: string[]): Promise<void> {
  const { jobsRoot } = jobEnv();
  for (const runId of runIds) {
    const job = readJob(jobDir(jobsRoot, runId));
    if (!job || job.result || !["queued", "paused"].includes(await jobLiveness(job))) continue;
    await stopJob(job.dir).catch(() => undefined);
  }
}

/** Forget a channel, with its downloads that haven't started. One that runs is finished, and every file stays. */
export async function stopFollowing({ id }: Pick<Follow, "id">): Promise<void> {
  // What waits by its file, not by the view: the background check may have queued more since that was drawn.
  const follow = await removeFollow(followsDir(), id);
  await dropWaiting(follow?.queued.map(({ runId }) => runId) ?? []);
}

/** What a look at the followed channels works with. */
export function followDeps(signal?: AbortSignal): CheckDeps {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  return {
    list: (source, range) => fetchListing(source, range, signal),
    jobEnd,
    queue,
    dropWaiting,
    resumeBlocked,
    freeBytes,
    notify: (title, message) => (prefs.notifyWhenFinished === false ? Promise.resolve() : notify(title, message)),
    now: Date.now,
    // Enough to keep the queue busy until the next look, few enough to leave it readable.
    room: limitsEnabled() ? 15 : 30,
    signal,
  };
}

/** A new follow, with its whole first reading still to come. */
export function newFollow(
  o: Pick<Follow, "url" | "title" | "sources" | "folder" | "media" | "mode" | "everyMs">,
): Follow {
  return {
    schema: 1,
    id: randomUUID(),
    ...o,
    site: siteOf(o.url),
    createdAt: Date.now(),
    nextCheckAt: 0,
    errors: 0,
    listing: { source: 0, next: 1 },
    seen: [],
    pending: [],
    queued: [],
    retry: [],
    failed: [],
    recent: [],
    saved: 0,
    skipped: 0,
  };
}

/** The link whose list is read for `url`: an Apple Podcasts show's own feed, else the link itself. */
export async function openFollowLink(url: string): Promise<string> {
  const lookup = feedOfApplePodcast(url);
  if (!lookup) return url;
  const answer = await safeFetch(lookup, { accept: ["application/json", "text/javascript"] });
  const found = JSON.parse(answer.body.toString("utf8")) as { results?: { feedUrl?: unknown }[] } | null;
  const feed = found?.results?.[0]?.feedUrl;
  if (typeof feed !== "string" || !/^https?:\/\//i.test(feed)) {
    throw new Error("Apple Podcasts names no public feed for this show.");
  }
  return feed;
}

const LAUNCH_WAIT_MS = 4_000;

/**
 * Have what is due looked at now: by the background command, which goes on when Raycast is closed, or right here when
 * Raycast doesn't run it. Resolves once one of them is at it.
 */
export async function checkSoon(): Promise<void> {
  const root = followsDir();
  const from = Date.now();
  try {
    await launchCommand({ name: "check-follows", type: LaunchType.Background });
    // A second is lost where files only have whole seconds for a time.
    while (Date.now() - from < LAUNCH_WAIT_MS) {
      if ((lastBackgroundRun(root) ?? 0) >= from - 1_000) return;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  } catch {
    /* turned off: done here */
  }
  void checkFollows(root, followDeps()).catch(() => undefined);
}
