import { useEffect, useState } from "react";
import { DownloadSession } from "../lib/download-session.js";
import { errorText } from "../lib/format.js";
import { readJob, watchJob } from "../lib/jobs/client.js";
import type { VideoJobSpec } from "../lib/jobs/files.js";
import { jobEnv } from "../lib/jobs/env.js";
import { finishSession, settleFinishedJobs } from "../lib/jobs/settle.js";
import { stopRunningJob } from "../lib/jobs/use-running-jobs.js";
import { describeVideoOutcome } from "../lib/video-outcome.js";
import { DownloadView } from "./download-view.js";

/** The session a job's view shows, with the job's order; an ended session when the folder cannot be read. */
function openJob(dir: string): { session: DownloadSession; spec?: VideoJobSpec } {
  const job = readJob(dir);
  if (!job) {
    const session = new DownloadSession({ kind: "video", url: "", folder: dir });
    session.fail({ title: "Download Not Found" });
    return { session };
  }
  const session = new DownloadSession(job.spec.init, job.spec.createdAt);
  if (job.state) session.adopt(job.state.snapshot);
  // Set before the first render, so Stop Download is there from the start.
  session.onStop(() => void stopRunningJob(dir));
  return { session, spec: job.spec };
}

/** DownloadView for a job this command did not start: follows state.json, and Stop Download stops the job. */
export function JobView({ dir }: { dir: string }) {
  const [{ session, spec }] = useState(() => openJob(dir));

  useEffect(() => {
    if (!spec) return;
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      try {
        const result = await watchJob(dir, { onSnapshot: (s) => session.adopt(s), signal, viewer: true });
        // Whoever settles the job records it; this view only shows how it ended. Settling here (when nobody else is
        // watching) gives the outcome the cooldown's wording when the job started one.
        const settled = await settleFinishedJobs(jobEnv());
        if (signal.aborted) return;
        const entry = settled.find((s) => s.runId === result.runId);
        session.adopt(result.snapshot);
        if (entry) {
          finishSession(session, entry.outcome, result.finishedAt);
        } else {
          // Settled by the command that started it, or by another: the same wording, without the cooldown's.
          const outcome = describeVideoOutcome({
            outcome: result.outcome,
            savedCount: result.savedCount,
            list: spec.list,
            noun: spec.noun,
            verb: spec.verb,
            folder: spec.init.folder,
          });
          finishSession(session, outcome, result.finishedAt);
        }
      } catch (error) {
        if (signal.aborted) return;
        // A folder removed while it was watched is a download that is gone, not one that failed.
        if (!readJob(dir)) session.fail({ title: "Download Not Found" });
        else session.fail({ title: "Download Failed", message: errorText(error) });
      }
    })();
    // Leaving the view stops watching; the download goes on until Stop Download.
    return () => controller.abort();
  }, [dir, session, spec]);

  return <DownloadView session={session} />;
}
