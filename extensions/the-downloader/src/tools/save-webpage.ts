import path from "node:path";
import { Tool, getPreferenceValues } from "@raycast/api";
import { aiLink, assertSource } from "../lib/ai-save.js";
import { saveModeLabel } from "../lib/filetype.js";
import { recordDownload } from "../lib/history.js";
import { requireDestination } from "../lib/destination.js";
import { archiveNote } from "../lib/page-markdown.js";
import { assertPublicHost } from "../lib/safe-fetch.js";
import { markdownPath } from "../utils.js";
import { AlreadyRunningError, PausedJobError, SettledElsewhereError, runBackgroundJob } from "../lib/jobs/client.js";
import { alreadyToolText, pausedToolText } from "../lib/jobs/queue-view.js";
import { jobEnv, settleOnStart } from "../lib/jobs/env.js";
import type { WebsiteValue } from "../lib/jobs/files.js";
import { websiteJob } from "../lib/jobs/other-jobs.js";
import { settleFailed, settledOutcome } from "../lib/jobs/settle.js";
import { markSettledAfter } from "../lib/jobs/video-job.js";
import { flushMenuBarRefresh } from "../lib/menu-bar-refresh.js";

type Input = {
  /**
   * The web page to save: an article, a documentation page, any page that isn't a video or a social post.
   */
  url: string;
};

function requireMarkdown(input: Input) {
  if ("format" in input && input.format !== undefined && input.format !== "markdown") {
    throw new Error("AI saves pages as Markdown only. For HTML, open Download and choose Complete or Lightweight.");
  }
}

/** A save writes a file the user didn't pick in a form: ask first, and say what and where. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  requireMarkdown(input);
  return {
    message: "Save this page as a Markdown note?",
    info: [
      { name: "Link", value: String(input.url ?? "") },
      { name: "Format", value: saveModeLabel("markdown") },
      { name: "Folder", value: markdownPath },
    ],
  };
};

/**
 * Save a web page as a Markdown note only. For HTML, use the manual Download command.
 * Use this tool when the user asks to save, keep, archive
 * or download a page or article — to read or summarize one, use read-link,
 * which saves nothing. Returns the saved file's path. Refuses local and
 * private network addresses.
 */
export default async function tool(input: Input) {
  try {
    return await run(input);
  } finally {
    // The download it started may have ended a moment ago: the menu bar's last refresh is launched before the tool ends.
    await flushMenuBarRefresh();
  }
}

async function run(input: Input) {
  // Downloads that finished while no command was open: recorded and counted now, without holding up this tool.
  void settleOnStart();
  requireMarkdown(input);
  const url = aiLink(input.url);
  assertSource(url, "webpage");
  // A prompt-injected link could point at the router or a service on this
  // computer and save the answer into the download folder.
  await assertPublicHost(url, { action: "save" });

  const prefs = getPreferenceValues<ExtensionPreferences>();
  const startedAt = Date.now();
  const folder = markdownPath;
  await requireDestination(folder, undefined, true);
  // The background job, once it started: its id names the history entry, and its folder is marked settled at the end.
  let job: { runId: string; dir: string };
  let saved: WebsiteValue;
  try {
    // The worker runs it, so it finishes even when the chat is closed; Download History shows it then.
    const started = await runBackgroundJob(
      jobEnv(),
      websiteJob({
        init: { kind: "website", url, folder, format: saveModeLabel("markdown") },
        save: { mode: "markdown", localImages: !!prefs.markdownImages },
        titles: { done: "Saved", failed: "Save Failed" },
      }),
      // A page can only be paused while it waits in the queue; that ends the wait, and nothing is settled here.
      { whenPaused: "reject" },
    );
    job = { runId: started.runId, dir: started.dir };
    saved = started.value;
  } catch (error) {
    if (error instanceof PausedJobError) return pausedToolText(error.reason);
    if (error instanceof AlreadyRunningError) throw new Error(alreadyToolText(error.state));
    if (error instanceof SettledElsewhereError) {
      // The other command recorded it; this one only says how it ended.
      const elsewhere = settledOutcome(error.dir);
      if (elsewhere && elsewhere.outcome.status !== "done") {
        const { title, message } = elsewhere.outcome;
        throw new Error(message ? `${title}: ${message}` : title);
      }
      throw new Error("The download finished. See it in Download History.");
    }
    await settleFailed(error);
    throw error;
  }
  const { filePath, title, archive } = saved;
  const note = archiveNote(archive);

  // Show AI saves in the Download History too, under the job's id: a later settle of the job replaces this entry.
  const recorded = recordDownload({
    id: job.runId,
    url,
    kind: "website",
    status: "done",
    title,
    format: saveModeLabel("markdown"),
    folder,
    filePath,
    startedAt,
    finishedAt: Date.now(),
  });
  // Last, once the entry is in the history: until then a later start would settle the job again.
  await markSettledAfter(job.dir, recorded);

  return {
    savedPath: filePath,
    fileName: path.basename(filePath),
    title,
    format: saveModeLabel("markdown"),
    ...(note ? { note } : {}),
  };
}
