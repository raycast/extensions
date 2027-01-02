import { useCallback, useEffect, useRef, useState } from "react";
import type { Cli } from "../cli/client";
import type { Job, Source } from "../cli/documents";
import { showError } from "./feedback";
import { endedJobs, trackJob } from "./rows";
import type { TrackedJob } from "./rows";

const IDLE_INTERVAL_MS = 2_000;
const RUNNING_INTERVAL_MS = 1_000;

export interface LiveSources {
  sources: Source[];
  jobs: Job[];
  isLoading: boolean;
  error: unknown;
  refresh: () => void;
  /** Reports the end of a job even when it finishes before the first poll sees it. */
  follow: (job: TrackedJob) => void;
}

export function useLiveSources(cli: Cli, onJobEnded: (job: TrackedJob) => void): LiveSources {
  const [snapshot, setSnapshot] = useState<{ sources: Source[]; jobs: Job[] } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [generation, setGeneration] = useState(0);
  const tracked = useRef<TrackedJob[]>([]);
  const currentPoll = useRef<AbortController | null>(null);
  const jobEnded = useRef(onJobEnded);

  useEffect(() => {
    jobEnded.current = onJobEnded;
  }, [onJobEnded]);

  useEffect(() => {
    const controller = new AbortController();
    currentPoll.current = controller;
    const { signal } = controller;
    let timer: NodeJS.Timeout | undefined;
    let isFailing = false;

    async function poll() {
      try {
        const [sources, jobs] = await Promise.all([cli.sources(signal), cli.jobs(signal)]);
        if (signal.aborted) return;
        const ended = endedJobs(tracked.current, jobs);
        tracked.current = jobs.map(trackJob);
        setSnapshot({ sources, jobs });
        setError(null);
        isFailing = false;
        ended.forEach((job) => jobEnded.current(job));
      } catch (cause) {
        if (signal.aborted) return;
        setError(cause);
        if (!isFailing) void showError(cause);
        isFailing = true;
      }
      timer = setTimeout(poll, tracked.current.length > 0 ? RUNNING_INTERVAL_MS : IDLE_INTERVAL_MS);
    }

    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [cli, generation]);

  const refresh = useCallback(() => {
    // A poll already under way may have read `status` before the change that prompted this refresh.
    currentPoll.current?.abort();
    setGeneration((current) => current + 1);
  }, []);

  const follow = useCallback(
    (job: TrackedJob) => {
      tracked.current = [...tracked.current, job];
      refresh();
    },
    [refresh],
  );

  return {
    sources: snapshot?.sources ?? [],
    jobs: snapshot?.jobs ?? [],
    isLoading: snapshot === null && error === null,
    error,
    refresh,
    follow,
  };
}
