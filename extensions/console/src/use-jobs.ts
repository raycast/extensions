import path from "node:path";
import { environment } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useState } from "react";
import { type JobState, listJobs } from "./lib/jobs.ts";

export const JOBS_FOLDER = path.join(environment.supportPath, "jobs");
const REFRESH_INTERVAL = 250;

/** All runs, newest first. They are read again while at least one of them is running. */
export function useJobs() {
  const [jobs, setJobs] = useState<JobState[]>();
  const refresh = useCallback(async () => {
    try {
      setJobs(await listJobs(JOBS_FOLDER));
    } catch (error) {
      setJobs((current) => current ?? []);
      await showFailureToast(error, { title: "Could not read earlier runs" });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const isRunning = jobs?.some(({ status }) => status === "running") ?? false;
  useEffect(() => {
    if (!isRunning) return;
    let timer: NodeJS.Timeout;
    const tick = async () => {
      await refresh();
      timer = setTimeout(tick, REFRESH_INTERVAL);
    };
    timer = setTimeout(tick, REFRESH_INTERVAL);
    return () => clearTimeout(timer);
  }, [isRunning, refresh]);

  return { jobs: jobs ?? [], isLoading: !jobs, refresh };
}
