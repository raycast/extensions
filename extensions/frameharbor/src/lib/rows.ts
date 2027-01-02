import type { Job, Source } from "../cli/documents";
import { formatDuration, formatPercent, formatRate } from "./format";

export interface SourceRow {
  source: Source;
  job: Job | null;
}

export interface SourceSections {
  cards: SourceRow[];
  volumes: SourceRow[];
  folders: SourceRow[];
}

export function buildSections(sources: Source[], jobs: Job[]): SourceSections {
  const jobsByPath = new Map(jobs.map((job) => [job.source.path, job]));
  const mounted = sources.map((source) => ({ source, job: jobsByPath.get(source.path) ?? null }));
  const listed = new Set(sources.map((source) => source.path));
  // `sources` only knows mounted volumes, so a folder being ingested shows up through its job.
  const unlisted = jobs.filter((job) => !listed.has(job.source.path)).map((job) => ({ source: job.source, job }));
  return {
    cards: mounted.filter((row) => row.source.is_card),
    volumes: mounted.filter((row) => !row.source.is_card),
    folders: unlisted,
  };
}

const PHASES: Record<Job["progress"]["phase"], string> = {
  copying: "Copying",
  verifying: "Verifying",
  finishing: "Finishing",
};

export function phaseLabel(job: Job): string {
  return PHASES[job.progress.phase];
}

export function progressParts({ progress }: Job): string[] {
  const parts = [formatPercent(progress.fraction)];
  if (progress.phase === "finishing") return parts;
  if (progress.bytes_per_sec !== null) parts.push(formatRate(progress.bytes_per_sec));
  if (progress.eta_secs !== null) parts.push(`${formatDuration(progress.eta_secs)} left`);
  return parts;
}

export interface TrackedJob {
  jobId: string;
  sourceName: string;
}

export function trackJob(job: Job): TrackedJob {
  return { jobId: job.job_id, sourceName: job.source.name };
}

export function endedJobs(tracked: TrackedJob[], running: Job[]): TrackedJob[] {
  const runningIds = new Set(running.map((job) => job.job_id));
  return tracked.filter(({ jobId }) => !runningIds.has(jobId));
}
