// What the action panels start: backups, updates, agent updates, refreshes
// and retries. Each gesture gets one Idempotency-Key, reused by "Try Again"
// after a network failure; each follows its job to the outcome, never stopping
// at "started".

import { Alert, Icon, Toast, confirmAlert, open, showToast } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { can, type Account } from "./accounts";
import { isApiError } from "./api/client";
import type { Job, Site, UpdateRequest } from "./api/types";
import { fetchJob, startAgentUpdate, startBackup, startRefresh, startRetry, startUpdates } from "./data";
import { showErrorToast, type ActionVerb } from "./errors";
import { concludeToast, followJob, refreshFleetStatus } from "./jobs";
import { billingUrl } from "./urls";

type SiteLike = Pick<Site, "id" | "name"> & Partial<Pick<Site, "read_only">>;

export interface ActionOptions {
  /** Reload what the command shows, once the job is over. */
  onDone?: () => void;
  /** ConstellaWP accepted the request: a form closes only then. */
  onAccepted?: () => void;
  /** ConstellaWP refused it, or couldn't be reached: a form stays open with what was typed. */
  onRefused?: () => void;
}

async function startToast(title: string, site: SiteLike): Promise<Toast> {
  return showToast({ style: Toast.Style.Animated, title, message: site.name });
}

/** Follow a job to its end, say how it went, and reload. */
async function followToEnd(account: Account, job: Job, toast: Toast, options?: ActionOptions): Promise<Job> {
  const last = can(account, "jobs:read") ? await followJob(account, job, toast) : job;
  concludeToast(toast, last);
  options?.onDone?.();
  void refreshFleetStatus();
  return last;
}

/**
 * Say why an action was refused. A site already busy hands over to the job
 * holding it, which the toast then follows.
 */
async function refused(
  error: unknown,
  account: Account,
  toast: Toast,
  verb: ActionVerb,
  retry: () => Promise<void>,
  options?: ActionOptions,
): Promise<void> {
  if (isApiError(error) && error.code === "site_busy" && error.job?.id && can(account, "jobs:read")) {
    Object.assign(toast, {
      style: Toast.Style.Animated,
      title: "Already Running on This Site",
      message: error.message,
    });
    try {
      const busy = await fetchJob(account, error.job.id);
      await followToEnd(account, busy, toast, options);
      return;
    } catch {
      // Fall through to the refusal itself.
    }
  }
  await showErrorToast(error, account, { toast, verb, retry: () => void retry(), onNotFound: options?.onDone });
}

function readOnlyToast(account: Account, site: SiteLike): Promise<Toast> {
  return showToast({
    style: Toast.Style.Failure,
    title: "Site Is Read-Only",
    message: `${site.name} is beyond what your plan covers: nothing new runs on it.`,
    primaryAction: { title: "Open Billing", onAction: () => open(billingUrl(account)) },
  });
}

// ── Backup ───────────────────────────────────────────────────────────────

/** Take a full backup now. A backup alone needs no confirmation. */
export async function backUpSite(
  account: Account,
  site: SiteLike,
  description?: string,
  options?: ActionOptions,
): Promise<void> {
  if (site.read_only) {
    options?.onRefused?.();
    await readOnlyToast(account, site);
    return;
  }

  const key = randomUUID();
  const run = async (): Promise<void> => {
    const toast = await startToast("Starting Backup…", site);
    let accepted = false;
    try {
      const { job } = await startBackup(account, site.id, key, description?.trim() || undefined);
      accepted = true;
      options?.onAccepted?.();
      await followToEnd(account, job, toast, options);
    } catch (error) {
      if (!accepted) options?.onRefused?.();
      await refused(error, account, toast, "back up sites", run, options);
    }
  };
  await run();
}

// ── Updates ──────────────────────────────────────────────────────────────

/** What to update: everything, or named items. `backup_first` is asked for separately. */
export type UpdateSelection = Omit<UpdateRequest, "backup_first">;

/**
 * Run updates with the backup choice the person made. The API requires that
 * choice (`backup_first`, no default): the confirmation screen asks for it.
 */
export async function updateSite(
  account: Account,
  site: SiteLike,
  selection: UpdateSelection,
  backupFirst: boolean,
  options?: ActionOptions,
): Promise<void> {
  const key = randomUUID();
  const run = async (): Promise<void> => {
    const toast = await startToast(backupFirst ? "Starting Backup and Updates…" : "Starting Updates…", site);
    try {
      const { job, backup_job: backupJob } = await startUpdates(account, site.id, key, {
        ...selection,
        backup_first: backupFirst,
      });
      // The update waits for its backup: follow the backup first.
      if (backupJob && can(account, "jobs:read")) await followJob(account, backupJob, toast);
      await followToEnd(account, job, toast, options);
    } catch (error) {
      await refused(error, account, toast, "run updates", run, options);
    }
  };
  await run();
}

// ── Agent update ─────────────────────────────────────────────────────────

export async function updateAgentOnSite(
  account: Account,
  site: SiteLike & Partial<Pick<Site, "agent_version">>,
  options?: ActionOptions,
): Promise<void> {
  const confirmed = await confirmAlert({
    title: `Update the ConstellaWP agent on ${site.name}?`,
    message: site.agent_version ? `It runs version ${site.agent_version}.` : undefined,
    icon: Icon.ArrowUpCircle,
    primaryAction: { title: "Update Agent", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) return;

  const key = randomUUID();
  const run = async (): Promise<void> => {
    const toast = await startToast("Starting Agent Update…", site);
    try {
      const { job } = await startAgentUpdate(account, site.id, key);
      await followToEnd(account, job, toast, options);
    } catch (error) {
      await refused(error, account, toast, "update the agent", run, options);
    }
  };
  await run();
}

// ── Refresh ──────────────────────────────────────────────────────────────

/** Ask the site how it is now, and sync its plugins and themes. */
export async function refreshSiteNow(account: Account, site: SiteLike, options?: ActionOptions): Promise<void> {
  const key = randomUUID();
  const run = async (): Promise<void> => {
    const toast = await startToast("Refreshing Site…", site);
    try {
      const { inventory_job: inventoryJob } = await startRefresh(account, site.id, key);
      if (inventoryJob) {
        await followToEnd(account, inventoryJob, toast, options);
      } else {
        Object.assign(toast, { style: Toast.Style.Success, title: "Site Refreshed", message: site.name });
        options?.onDone?.();
      }
    } catch (error) {
      await refused(error, account, toast, "refresh sites", run, options);
    }
  };
  await run();
}

// ── Retry ────────────────────────────────────────────────────────────────

/** The ability that starts this kind of job again. */
export function retryAbility(job: Job): string {
  if (job.type === "backup") return "backups:create";
  if (job.type === "inventory") return "sites:sync";
  return "updates:run";
}

export function canRetry(account: Account, job: Job): boolean {
  return (
    job.status === "failed" &&
    job.type !== "restore" &&
    job.type !== "server_restore" &&
    can(account, retryAbility(job))
  );
}

export async function retryFailedJob(account: Account, job: Job, options?: ActionOptions): Promise<void> {
  if (job.type.startsWith("update")) {
    const confirmed = await confirmAlert({
      title: `Retry this ${job.agent_update ? "agent update" : "update"}?`,
      message: job.site_name ? `It runs again on ${job.site_name}, as it was first started.` : undefined,
      icon: Icon.RotateClockwise,
      primaryAction: { title: "Retry", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
  }

  const site = { id: job.site_id, name: job.site_name ?? "this site" };
  const key = randomUUID();
  const run = async (): Promise<void> => {
    const toast = await startToast("Retrying…", site);
    try {
      const { job: again } = await startRetry(account, job, key);
      await followToEnd(account, again, toast, options);
    } catch (error) {
      await refused(error, account, toast, "retry jobs", run, options);
    }
  };
  await run();
}
