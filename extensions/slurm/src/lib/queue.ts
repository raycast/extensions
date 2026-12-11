// Queue standing: priorities, fairshare, and what a pending job is waiting for.
//
// One SSH round trip (`fetchQueueSnapshot`) returns everything both consumers
// need — My Jobs (per-job queue position + your fairshare) and the job detail
// view (jobs ahead, dependency targets, running jobs that will free the nodes
// the scheduler picked). Every derivation is a pure function over the snapshot
// so it can be reasoned about without a cluster.
//
// Slurm facts this relies on (checked against 25.11 / priority/multifactor):
//   • `squeue --sort=-p,i` is the order the main scheduler walks pending jobs.
//     Backfill may start a lower-priority job earlier if it fits a gap, so
//     "position" is a priority rank, not a promise — the estimated start (%S)
//     is the scheduler's own forecast and is shown alongside.
//   • Only jobs pending for Priority / Resources (or not yet evaluated, None)
//     actually compete. Dependency / held / limit-blocked jobs are skipped by
//     the scheduler until that clears, so they are not "ahead" of anyone.
//   • `sprio` omits jobs that are not eligible yet (e.g. Dependency), so the
//     factor breakdown is optional; `%Q` from squeue always carries the total.
//   • `sshare -a` FairShare is 0..1 per *association* (account × user), so a
//     user in several accounts has several values; jobs are matched to theirs
//     via squeue %a. QoS (%q) is reported per job, never assumed — sites name
//     and weight QoS however they like.

import { runSsh } from "./ssh";
import { shellQuote } from "./shell";
import { splitRow } from "./rows";

export type PendingJob = {
  jobId: string; // squeue %i
  user: string;
  partition: string; // may be a comma list for multi-partition submissions
  name: string;
  priority: number | null;
  reason: string; // bare, e.g. "Priority"
  estStart: string; // %S, ISO or "N/A"
  schedNodes: string; // %Y, hostlist or "(null)"
  dependency: string; // %E, e.g. "afterok:61937(unfulfilled)" or "(null)"
  tres: string; // %b shorthand
  account: string; // %a
  qos: string; // %q
};

export type RunningJob = {
  jobId: string;
  user: string;
  name: string;
  partition: string;
  endTime: string; // %e ISO (time-limit deadline)
  startTime: string; // %S ISO (actual start)
  nodes: string; // %N hostlist
  tres: string;
};

// Weighted priority terms for one job, from sprio (the points that add up to
// %Q). Missing when sprio has no row (job not eligible yet, e.g. Dependency) or
// the cluster doesn't use priority/multifactor.
export type PriorityFactors = {
  total: number;
  age: number;
  fairshare: number;
  qos: number;
  partition: number;
  jobSize: number;
  nice: number;
};

export type QueueSnapshot = {
  pending: PendingJob[]; // scheduler order
  running: RunningJob[];
  fairshare: Record<string, number>; // user → best FairShare (0..1) over their associations. Plain record: survives useCachedPromise's JSON cache.
  fairshareByAssoc: Record<string, number>; // "account|user" → FairShare
  factors: Record<string, PriorityFactors>; // sprio jobId → terms, every eligible pending job; only fetched with a jobId (job detail). Plain record (JSON cache).
  fairshareError: string | null; // first line sshare printed when it produced no rows (missing, refused, no accounting)
};

const PEND_FMT = "%i|%u|%P|%j|%Q|%r|%S|%Y|%E|%b|%a|%q";
const RUN_FMT = "%i|%u|%j|%P|%e|%N|%b|%S";
const SPRIO_FMT = "%i|%Y|%A|%F|%Q|%P|%J|%N";

// The command starts with `sshare` on purpose: the demo dispatcher routes on the
// command prefix, and every other squeue-first command is already taken.
// `|| true` on the optional tools: sshare/sprio are absent or refused on some
// sites (no accounting storage, priority/basic), and that must degrade to "no
// fairshare / no breakdown" instead of failing the whole call. sshare's stderr
// is kept (2>&1): with -P every data row contains `|`, so any line without one
// is its error message, which the job detail turns into an explanation.
export function queueSnapshotCmd(opts: { jobId?: string; withRunning?: boolean }): string {
  const parts = [
    `sshare -h -P -a -o Account,User,FairShare 2>&1 || true`,
    `echo '---QPEND---'`,
    `squeue -h -t PENDING --sort=-p,i -o ${shellQuote(PEND_FMT)}`,
  ];
  if (opts.withRunning) {
    parts.push(`echo '---QRUN---'`, `squeue -h -t RUNNING -o ${shellQuote(RUN_FMT)}`);
  }
  // All eligible pending jobs, not just the one asked for: the job detail
  // compares fairshare + QoS points across everyone in the same line.
  if (opts.jobId) parts.push(`echo '---QPRIO---'`, `sprio -h -o ${shellQuote(SPRIO_FMT)} 2>/dev/null || true`);
  return parts.join("; ");
}

export async function fetchQueueSnapshot(
  host: string,
  opts: { jobId?: string; withRunning?: boolean } = {},
): Promise<QueueSnapshot> {
  const out = await runSsh(host, queueSnapshotCmd(opts));
  return parseQueueSnapshot(out);
}

export function parseQueueSnapshot(out: string): QueueSnapshot {
  const block = (name: string): string => {
    const start = out.indexOf(`---${name}---`);
    if (start < 0) return "";
    const rest = out.slice(start + name.length + 6);
    const next = rest.search(/---Q[A-Z]+---/);
    return next < 0 ? rest : rest.slice(0, next);
  };
  const shareBlock = out.slice(0, Math.max(0, out.indexOf("---QPEND---")));

  const fairshare: Record<string, number> = {};
  const fairshareByAssoc: Record<string, number> = {};
  const shareErrors: string[] = [];
  for (const line of lines(shareBlock)) {
    if (!line.includes("|")) {
      shareErrors.push(line.trim());
      continue;
    }
    // Account names come indented by tree depth; parent (account) rows have an
    // empty User and are skipped.
    const [account, user, fs] = line.split("|").map((s) => s.trim());
    const v = Number(fs);
    if (!user || fs === "" || fs === undefined || !Number.isFinite(v)) continue;
    fairshareByAssoc[`${account}|${user}`] = v;
    fairshare[user] = Math.max(fairshare[user] ?? 0, v);
  }

  const pending = lines(block("QPEND")).map((l): PendingJob => {
    const p = splitRow(l, 12, 3);
    return {
      jobId: p[0] ?? "",
      user: p[1] ?? "",
      partition: p[2] ?? "",
      name: p[3] ?? "",
      priority: toNum(p[4]),
      reason: (p[5] ?? "").replace(/^\(|\)$/g, ""),
      estStart: p[6] ?? "",
      schedNodes: p[7] ?? "",
      dependency: p[8] ?? "",
      tres: p[9] ?? "",
      account: p[10] ?? "",
      qos: p[11] ?? "",
    };
  });

  const running = lines(block("QRUN")).map((l): RunningJob => {
    const p = splitRow(l, 8, 2);
    return {
      jobId: p[0] ?? "",
      user: p[1] ?? "",
      name: p[2] ?? "",
      partition: p[3] ?? "",
      endTime: p[4] ?? "",
      nodes: p[5] ?? "",
      tres: p[6] ?? "",
      startTime: p[7] ?? "",
    };
  });

  const factors: Record<string, PriorityFactors> = {};
  for (const row of lines(block("QPRIO"))) {
    const [id, ...rest] = row.split("|").map((s) => s.trim());
    if (!id) continue;
    const p = rest.map((s) => toNum(s) ?? 0);
    factors[id] = { total: p[0], age: p[1], fairshare: p[2], qos: p[3], partition: p[4], jobSize: p[5], nice: p[6] };
  }

  const fairshareError = Object.keys(fairshareByAssoc).length ? null : (shareErrors[0] ?? null);
  return { pending, running, fairshare, fairshareByAssoc, factors, fairshareError };
}

// ---------- derivations ----------

// sprio's terms for a pending job. sprio may print an array job under its base
// id while squeue's %i carries the task notation, so fall back to that.
export function factorsOf(snap: QueueSnapshot, jobId: string): PriorityFactors | null {
  return snap.factors[jobId] ?? snap.factors[jobId.replace(/_.*$/, "")] ?? null;
}

// Reasons under which a pending job is actually being considered by the
// scheduler, i.e. competing for resources in priority order.
const COMPETING = new Set(["Priority", "Resources", "None", ""]);

export function isCompeting(j: PendingJob): boolean {
  return COMPETING.has(j.reason);
}

function sharesPartition(a: string, b: string): boolean {
  const bs = new Set(b.split(","));
  return a.split(",").some((p) => bs.has(p));
}

function findPending(snap: QueueSnapshot, jobId: string): PendingJob | undefined {
  return snap.pending.find((j) => j.jobId === jobId) ?? snap.pending.find((j) => j.jobId.replace(/_.*$/, "") === jobId);
}

export type QueueStanding = {
  job: PendingJob;
  competing: boolean;
  position: number | null; // 1-based among competing jobs in its partition(s); null if not competing
  of: number; // competing jobs in its partition(s)
  ahead: PendingJob[]; // competing jobs with strictly better scheduler order
  behind: PendingJob[]; // competing jobs after it
};

export function queueStanding(snap: QueueSnapshot, jobId: string): QueueStanding | null {
  const job = findPending(snap, jobId);
  if (!job) return null;
  const peers = snap.pending.filter((j) => isCompeting(j) && sharesPartition(j.partition, job.partition));
  const competing = isCompeting(job);
  if (!competing) return { job, competing, position: null, of: peers.length, ahead: [], behind: [] };
  // snap.pending is already in scheduler order, so "ahead" is simply everything before us.
  const idx = peers.findIndex((j) => j.jobId === job.jobId);
  const ahead = idx < 0 ? [] : peers.slice(0, idx);
  const behind = idx < 0 ? [] : peers.slice(idx + 1);
  return { job, competing, position: idx < 0 ? null : idx + 1, of: peers.length, ahead, behind };
}

export type DependencyTarget = {
  kind: string; // afterok / afterany / afternotok / after / singleton / …
  jobId: string;
  status: "pending" | "running" | "gone";
  pending?: PendingJob;
  running?: RunningJob;
};

// `afterok:61937(unfulfilled),afterany:61994_*(unfulfilled)`; `?` separates
// OR-dependencies. Fulfilled terms are dropped by Slurm, so everything listed
// is still outstanding. `singleton` has no job id and is reported as-is.
export function dependencyTargets(snap: QueueSnapshot, dependency: string): DependencyTarget[] {
  const raw = (dependency ?? "").trim();
  if (!raw || raw === "(null)") return [];
  const out: DependencyTarget[] = [];
  for (const term of raw.split(/[,?]/)) {
    const m = /^([a-z_]+)(?::(.+))?$/i.exec(term.replace(/\(.*\)$/, "").trim());
    if (!m) continue;
    const kind = m[1];
    for (const idPart of (m[2] ?? "").split(":")) {
      // "61994_*" → the whole array; "61994_3" → one task; drop "+time" offsets.
      const id = idPart.replace(/\+.*$/, "").replace(/_\*$/, "");
      if (!id) continue;
      // A single task ("61994_3") matches itself exactly, or a still-pending
      // range of its array ("61994_[1-10]"), never a sibling task; a whole
      // array ("61994") matches any of its tasks.
      const base = id.replace(/_.*$/, "");
      const task = id !== base;
      const sameArray = (j: { jobId: string }) => j.jobId.replace(/_.*$/, "") === base;
      const run = snap.running.find((r) => r.jobId === id) ?? (task ? undefined : snap.running.find(sameArray));
      const pend =
        snap.pending.find((p) => p.jobId === id) ??
        (task ? snap.pending.find((p) => p.jobId.startsWith(`${base}_[`)) : snap.pending.find(sameArray));
      out.push({
        kind,
        jobId: id,
        status: run ? "running" : pend ? "pending" : "gone",
        running: run,
        pending: pend,
      });
    }
  }
  return out;
}

export type UserStanding = {
  fairshare: number | null;
  // Rank of your fairshare among users who currently have a competing pending
  // job — the people you are actually racing. 1 = best (highest fairshare).
  rank: number | null;
  rivals: number; // users in that comparison, you included
};

export function userStanding(snap: QueueSnapshot, user: string): UserStanding {
  const fs = snap.fairshare[user];
  if (fs == null) return { fairshare: null, rank: null, rivals: 0 };
  const users = new Set(snap.pending.filter(isCompeting).map((j) => j.user));
  users.add(user);
  const scores = [...users].map((u) => snap.fairshare[u]).filter((v): v is number => v != null);
  const rank = 1 + scores.filter((v) => v > fs).length;
  return { fairshare: fs, rank, rivals: scores.length };
}

// FairShare of the association a pending job runs under; falls back to the
// user's best value when sshare doesn't list that association.
export function fairshareOf(snap: QueueSnapshot, job: PendingJob): number | null {
  return snap.fairshareByAssoc?.[`${job.account}|${job.user}`] ?? snap.fairshare[job.user] ?? null;
}

// ---------- tiny helpers ----------

function lines(block: string): string[] {
  return block
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

function toNum(v: string | undefined): number | null {
  const n = Number((v ?? "").trim());
  return (v ?? "").trim() !== "" && Number.isFinite(n) ? n : null;
}
