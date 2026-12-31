// One-line reasons for features a cluster can't support. Shown in place of the
// missing chart or number, so a blank never looks like a bug. Short, factual,
// no advice the user can't act on.

import type { PendingJob, QueueSnapshot } from "./queue";
import type { SitePolicy } from "./site";

/** Why the fairshare comparison is missing for a job competing on priority; null if nothing to explain. */
export function fairshareNote(
  queue: QueueSnapshot,
  policy: SitePolicy | null | undefined,
  line: PendingJob[],
  self: PendingJob,
): string | null {
  if (policy?.priorityType === "priority/basic")
    return "This cluster schedules first come, first served — no fairshare.";
  const err = queue.fairshareError;
  if (err) {
    if (/command not found/i.test(err)) return "Fairshare isn't shown: `sshare` isn't installed on the login node.";
    if (/access|permission|denied|privatedata/i.test(err)) return "This cluster hides fairshare from regular users.";
    if (/slurmdbd|database|accounting|storage/i.test(err) || policy?.accountingStorageType.endsWith("/none")) {
      return "Fairshare needs Slurm accounting (slurmdbd), which this cluster doesn't run.";
    }
    return `Fairshare unavailable: ${err}`;
  }
  const others = new Set(line.map((j) => j.user).filter((u) => u !== self.user));
  const visible = new Set(Object.keys(queue.fairshare));
  if (others.size && visible.size && [...others].every((u) => !visible.has(u))) {
    return "Other users' fairshare is hidden on this cluster.";
  }
  return null;
}

/** Suffix for a pending job without an estimated start. */
export function noStartReason(policy: SitePolicy | null | undefined): string | null {
  if (policy?.schedulerType === "sched/builtin") return "this cluster's scheduler doesn't publish start estimates";
  return null;
}

/** All Jobs section note when the site hides other users' jobs. */
export function hiddenJobsNote(policy: SitePolicy | null | undefined): string | null {
  return policy?.privateData.includes("jobs") ? "only your jobs are visible here" : null;
}

/**
 * The live metrics stream (`srun --overlap` on the job's node) failed. Maps the
 * usual srun/slurmd complaints to a reason; falls back to srun's own first line.
 */
export function metricsErrorText(stderr: string): string {
  const s = stderr.trim();
  const first =
    s
      .split("\n")
      .find((l) => l.trim())
      ?.trim() ?? "";
  if (/unrecognized option.*overlap|invalid option.*overlap/i.test(s)) {
    return "Live CPU / RAM needs Slurm 20.11 or newer (srun --overlap).";
  }
  if (/srun: command not found/i.test(s))
    return "Live CPU / RAM isn't available: srun isn't installed on the login node.";
  if (/Invalid job id|already completing|has completed|Job has finished/i.test(s)) return "The job finished.";
  if (
    /Access.?permission denied|not allowed|Unable to create step.*(denied|permission)|Operation not permitted/i.test(s)
  ) {
    return "This cluster doesn't allow attaching to running jobs from the login node.";
  }
  if (
    /step creation (temporarily )?disabled|Unable to create step|Requested node configuration is not available/i.test(s)
  ) {
    return "Slurm couldn't start a monitoring step in this job (no free resources in the allocation).";
  }
  if (/nvidia-smi: (command )?not found/i.test(s)) return "nvidia-smi isn't installed on the job's node.";
  return first ? `Live metrics unavailable: ${first}` : "Live metrics unavailable.";
}
