import { useEffect, useState } from "react";
import { DownloadSession } from "../lib/download-session.js";
import { errorText } from "../lib/format.js";
import { jobSnapshot, readJob, watchJob } from "../lib/jobs/client.js";
import type { JobSpec } from "../lib/jobs/files.js";
import { jobEnv } from "../lib/jobs/env.js";
import { finishSession, settleFinishedJobs } from "../lib/jobs/settle.js";
import { stopRunningJob } from "../lib/jobs/use-running-jobs.js";
import { describeJobOutcome } from "../lib/job-outcome.js";
import { DownloadView } from "./download-view.js";

/** The session a job's view shows, with the job's order; an ended session when the folder cannot be read. */
function openJob(dir: string): { session: DownloadSession; spec?: JobSpec } {
  const job = readJob(dir);
  if (!job) {
    const session = new DownloadSession({ kind: "video", url: "", folder: dir });
    session.fail({ title: "Download Not Found" });
    return { session };
  }
  const session = new DownloadSession(job.spec.init, job.spec.createdAt);
  // As the watch below sees it: a recording being converted after its worker died reads as being saved, not as
  // still recording with Stop and Save on offer.
  if (job.state) session.adopt(jobSnapshot(job));
  // Set before the first render, so Stop Download is there from the start.
  session.onStop((mode) => void stopRunningJob(dir, mode));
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
          const outcome = describeJobOutcome(spec, result);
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
