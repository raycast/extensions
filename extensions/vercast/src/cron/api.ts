import { CronExpressionParser } from "cron-parser";
import cronstrue from "cronstrue";
import { cached, request } from "../project-insights/api";
import { ProjectSelection } from "../project-insights/types";
export type CronDefinition = { host: string; path: string; schedule: string; description?: string };
export type CronJob = CronDefinition & { next?: number; description: string; error?: string; id: string };
type CronSettings = { definitions: CronDefinition[]; disabledAt?: number | null; enabledAt?: number };
export function upcomingJobs(settings: CronSettings, now = new Date()): CronJob[] {
  return settings.definitions
    .map((job): CronJob => {
      const id = `${job.host}:${job.path}:${job.schedule}`;
      try {
        if (job.schedule.trim().split(/\s+/).length !== 5) throw new Error("Expected a five-field cron expression");
        const next = settings.disabledAt
          ? undefined
          : CronExpressionParser.parse(job.schedule, { currentDate: now, tz: "UTC" }).next().getTime();
        return {
          ...job,
          id,
          next,
          description: cronstrue.toString(job.schedule, { use24HourTimeFormat: true }) + " (UTC)",
        };
      } catch (error) {
        return {
          ...job,
          id,
          description: job.schedule,
          error: error instanceof Error ? error.message : "Invalid cron expression",
        };
      }
    })
    .sort((a, b) => (a.next ?? Number.MAX_SAFE_INTEGER) - (b.next ?? Number.MAX_SAFE_INTEGER));
}
export async function loadCronJobs(selection: ProjectSelection, force = false) {
  const settings = await cached(
    "cron-jobs",
    selection,
    async () => {
      const url = new URL(`https://api.vercel.com/v9/projects/${encodeURIComponent(selection.projectId)}`);
      if (selection.teamId) url.searchParams.set("teamId", selection.teamId);
      const result = await request<{ crons?: CronSettings }>(url);
      const crons = result.crons ?? { definitions: [] };
      if (
        !Array.isArray(crons.definitions) ||
        crons.definitions.some(
          (job) =>
            !job || typeof job.host !== "string" || typeof job.path !== "string" || typeof job.schedule !== "string",
        )
      )
        throw new Error("Vercel returned invalid cron definitions");
      return crons;
    },
    force,
    5 * 60_000,
  );
  return { disabled: Boolean(settings.disabledAt), jobs: upcomingJobs(settings) };
}
export function relativeRun(timestamp: number, now = Date.now()) {
  const minutes = Math.max(1, Math.ceil((timestamp - now) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`;
}
