// Following a job until it ends, in a toast: "Backup queued", "Backing up…
// 42%", then the outcome. If Raycast closes the command, following stops and
// the job carries on in ConstellaWP: View Activity and the menu bar show it.

import { Clipboard, Color, Icon, LaunchType, Toast, launchCommand, open } from "@raycast/api";
import type { Account } from "./accounts";
import { isApiError } from "./api/client";
import type { Job } from "./api/types";
import { fetchJob } from "./data";

/** Never ask more often than this, whatever the API says. */
const MIN_POLL_SECONDS = 3;
/** Network hiccups tolerated in a row before giving up on following. */
const MAX_POLL_FAILURES = 3;
/** Past this, the toast hands over to the dashboard. */
const MAX_FOLLOW_MS = 2 * 3_600_000;

const FINISHED = new Set(["success", "warning", "failed"]);

export function isFinished(job: Job): boolean {
  return FINISHED.has(job.status) || job.poll_after_seconds === null;
}

export function isRunning(job: Job): boolean {
  return job.status === "queued" || job.status === "running";
}

type Kind = "backup" | "update" | "agent" | "inventory" | "other";

function kindOf(job: Job): Kind {
  if (job.agent_update) return "agent";
  if (job.type === "backup") return "backup";
  if (job.type.startsWith("update")) return "update";
  if (job.type === "inventory") return "inventory";
  return "other";
}

/** Title Case for a label the API writes in sentence case: "Pre-update backup" → "Pre-Update Backup". */
function titleCase(label: string): string {
  return label.replace(/(^|[\s-])([a-z])/g, (_, separator: string, letter: string) => separator + letter.toUpperCase());
}

function percent(job: Job): string {
  return job.progress !== null && job.progress > 0 ? ` ${job.progress}%` : "";
}

/** What the toast says while the job runs. */
export function progressText(job: Job): { title: string; message?: string } {
  const site = job.site_name ?? undefined;
  const kind = kindOf(job);

  if (job.status === "queued") {
    if (job.waiting_for_backup) return { title: "Updates Waiting for the Backup", message: site };
    const queued: Record<Kind, string> = {
      backup: "Backup Queued",
      update: "Updates Queued",
      agent: "Agent Update Queued",
      inventory: "Refresh Queued",
      other: `${titleCase(job.type_label)} Queued`,
    };
    return { title: queued[kind], message: site };
  }

  switch (kind) {
    case "backup":
      return { title: `Backing Up…${percent(job)}`, message: [site, job.progress_message].filter(Boolean).join(" · ") };
    case "update":
      return {
        title: job.current_item ? `Updating ${job.current_item.name}…` : `Updating…${percent(job)}`,
        message: site,
      };
    case "agent":
      return { title: "Updating the Agent…", message: site };
    case "inventory":
      return { title: "Checking for Updates…", message: site };
    default:
      return { title: `${titleCase(job.type_label)}…${percent(job)}`, message: site };
  }
}

function updatedSummary(job: Job): string | undefined {
  if (job.updated_count === null) return undefined;
  const attempted = job.updated_count + (job.failed_count ?? 0) + (job.blocked_count ?? 0);
  return attempted > 0 ? `Updated ${job.updated_count} of ${attempted}` : undefined;
}

/** The first reason an item failed, when the job gives no error of its own. */
function firstReason(job: Job): string | undefined {
  const reasons = Object.entries(job.reasons ?? {});
  if (reasons.length === 0) return undefined;
  const [item, reason] = reasons[0];
  const more = reasons.length > 1 ? ` (and ${reasons.length - 1} more)` : "";
  return `${item}: ${reason}${more}`;
}

/** What the toast says once the job is over. */
export function outcomeText(job: Job): { style: Toast.Style; title: string; message?: string } {
  const site = job.site_name ?? undefined;
  const kind = kindOf(job);
  const label = titleCase(job.type_label);

  if (job.status === "success") {
    const titles: Record<Kind, string> = {
      backup: "Backup Complete",
      update: updatedSummary(job) ?? "Updates Complete",
      agent: "Agent Updated",
      inventory: "Site Refreshed",
      other: `${label} Complete`,
    };
    return { style: Toast.Style.Success, title: titles[kind], message: site };
  }

  const detail = job.error ?? firstReason(job);
  if (job.status === "warning") {
    const title =
      kind === "update" ? (updatedSummary(job) ?? "Updated with Errors") : `${label} Finished with Warnings`;
    return { style: Toast.Style.Failure, title, message: [site, detail].filter(Boolean).join(": ") };
  }

  if (job.status === "failed") {
    return { style: Toast.Style.Failure, title: `${label} Failed`, message: [site, detail].filter(Boolean).join(": ") };
  }

  // Not over, but no longer followed.
  return {
    style: Toast.Style.Success,
    title: `${label} Still Running`,
    message: "It carries on in ConstellaWP: follow it there.",
  };
}

/** Icon of a job by its state, for lists. */
export function jobIcon(job: Job): { source: Icon; tintColor: Color } {
  switch (job.status) {
    case "success":
      return { source: Icon.CheckCircle, tintColor: Color.Green };
    case "warning":
      return { source: Icon.Warning, tintColor: Color.Orange };
    case "failed":
      return { source: Icon.XMarkCircle, tintColor: Color.Red };
    case "running":
      return { source: Icon.Clock, tintColor: Color.Blue };
    default:
      return { source: Icon.Circle, tintColor: Color.SecondaryText };
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Ask for the job again at the pace the API asks, updating the toast, until
 * it ends. Returns the last state seen.
 */
export async function followJob(account: Account, job: Job, toast: Toast): Promise<Job> {
  const startedAt = Date.now();
  let current = job;
  let failures = 0;

  while (!isFinished(current) && Date.now() - startedAt < MAX_FOLLOW_MS) {
    Object.assign(toast, { style: Toast.Style.Animated, ...progressText(current) });
    await sleep(Math.max(current.poll_after_seconds ?? MIN_POLL_SECONDS, MIN_POLL_SECONDS) * 1000);

    try {
      current = await fetchJob(account, current.id);
      failures = 0;
    } catch (error) {
      // A missing jobs:read ability or a gone job will not heal: stop following.
      if (isApiError(error) && error.status >= 400 && error.status < 500 && error.status !== 429) break;
      if (++failures >= MAX_POLL_FAILURES) break;
    }
  }

  return current;
}

/** Turn the toast into the outcome of the job, with a way to open it. */
export function concludeToast(toast: Toast, job: Job): void {
  const outcome = outcomeText(job);
  Object.assign(toast, outcome);
  toast.primaryAction = { title: "Open in ConstellaWP", onAction: () => open(job.dashboard_url) };
  const error = job.error;
  toast.secondaryAction = error ? { title: "Copy Error", onAction: () => Clipboard.copy(error) } : undefined;
}

/**
 * Refresh the menu bar after an action. Raycast only runs it once the person
 * has opened it, and the menu bar does not exist on Windows: failures are
 * expected and ignored.
 */
export async function refreshFleetStatus(): Promise<void> {
  if (process.platform !== "darwin") return;
  try {
    await launchCommand({ name: "fleet-status", type: LaunchType.Background });
  } catch {
    // Not activated yet.
  }
}
