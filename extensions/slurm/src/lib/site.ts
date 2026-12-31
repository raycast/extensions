// Cluster-wide Slurm settings that decide which of our features can work, read
// once per host from `scontrol show config`. Used only to *explain* missing
// data ("others' jobs are hidden on this cluster"), never to gate a fetch: if
// this probe fails we render exactly what we rendered before, without the note.

import { useCachedPromise } from "@raycast/utils";
import { runSsh } from "./ssh";

export type SitePolicy = {
  /** PrivateData flags, lower-case: "jobs", "usage", "nodes", "accounts", … */
  privateData: string[];
  /** e.g. "priority/multifactor", "priority/basic". */
  priorityType: string;
  /** e.g. "sched/backfill", "sched/builtin". */
  schedulerType: string;
  /** e.g. "accounting_storage/slurmdbd", "accounting_storage/none". */
  accountingStorageType: string;
};

export const SITE_POLICY_CMD =
  "scontrol show config 2>/dev/null | grep -E '^(PrivateData|PriorityType|SchedulerType|AccountingStorageType) '";

export function parseSitePolicy(out: string): SitePolicy {
  const kv: Record<string, string> = {};
  for (const line of out.split("\n")) {
    const m = /^(\w+)\s*=\s*(.*)$/.exec(line.trim());
    if (m) kv[m[1]] = m[2].trim();
  }
  const pd = (kv.PrivateData ?? "").toLowerCase();
  return {
    privateData: pd === "none" || !pd ? [] : pd.split(",").map((s) => s.trim()),
    priorityType: kv.PriorityType ?? "",
    schedulerType: kv.SchedulerType ?? "",
    accountingStorageType: kv.AccountingStorageType ?? "",
  };
}

// Settings only change with a slurmctld reconfigure, so one read per process
// is plenty. Failures are memoized as null too — this is decoration.
const cache = new Map<string, Promise<SitePolicy | null>>();

export function fetchSitePolicy(host: string): Promise<SitePolicy | null> {
  let p = cache.get(host);
  if (!p) {
    p = runSsh(host, SITE_POLICY_CMD, { timeout: 12_000 })
      .then(parseSitePolicy)
      .catch(() => null);
    cache.set(host, p);
  }
  return p;
}

/** Site policies for several hosts; a plain record so it survives the JSON cache. */
export function useSitePolicies(hosts: string[]): Record<string, SitePolicy | null> {
  const key = hosts.join("\n");
  const { data } = useCachedPromise(
    async (k: string) => {
      const list = k.split("\n").filter(Boolean);
      const values = await Promise.all(list.map((h) => fetchSitePolicy(h)));
      return Object.fromEntries(list.map((h, i) => [h, values[i]]));
    },
    [key],
    { execute: hosts.length > 0, keepPreviousData: true, onError: () => {} },
  );
  return data ?? {};
}

export function hides(policy: SitePolicy | null | undefined, what: string): boolean {
  return !!policy?.privateData.includes(what);
}
