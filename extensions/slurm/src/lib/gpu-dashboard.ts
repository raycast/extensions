// Live GPU telemetry from a cluster-side "GPU Cluster" dashboard.
//
// Some clusters run a small web app next to slurmctld that polls nvidia-smi on
// every compute node and attributes each GPU to the Slurm job holding it. Where
// it exists we get what Slurm itself cannot give us: *actual* utilization, VRAM,
// temperature and power, for every user's jobs, with no agent and no ownership
// requirement. (The `srun --overlap` streamer in metrics.ts can only sample jobs
// you own, and only after it has warmed up — see JobDetailView.)
//
// This file is the whole boundary to that service. It is not part of Slurm, we
// do not control it, and its shapes have already moved once — so every parse
// assumption lives here, everything is defensive, and callers only ever see the
// normalised types below or `null` for "this cluster has no dashboard".

import { runSsh } from "./ssh";

// ---------- normalised types ----------

export type DashboardGpu = {
  index: number;
  model: string; // full vendor string, e.g. "NVIDIA RTX PRO 6000 Blackwell Server Edition"
  util: number | null; // percent
  memUsedMiB: number | null;
  memTotalMiB: number | null;
  tempC: number | null;
  powerW: number | null;
  powerLimitW: number | null;
  // The Slurm job holding this GPU, in squeue %i notation (array tasks included);
  // null when the GPU is unallocated.
  jobId: string | null;
  user: string | null;
};

export type DashboardNode = {
  name: string;
  gpus: DashboardGpu[];
  // Mean util over *allocated* GPUs only. A node with 2 of 4 GPUs busy at 100%
  // reads 100%, not 50% — idle unallocated silicon is not the job's fault, and
  // averaging it in would hide a fully-loaded node behind a half-empty one.
  // null when nothing is allocated. (This matches the dashboard's own summary
  // arithmetic: its cluster-wide avg_util divides by gpus_used, not gpus_total.)
  utilPct: number | null;
  gpusAllocated: number;
  gpusTotal: number;
};

export type DashboardJobUsage = {
  jobId: string; // squeue %i notation
  gpuCount: number;
  utilPct: number | null; // mean over the job's allocated GPUs
  memUsedMiB: number | null; // mean over the job's allocated GPUs
  memTotalMiB: number | null; // per-GPU capacity (uniform within a model)
  model: string;
};

// Plain records rather than Maps on purpose: callers hold this in
// useCachedPromise, whose cache round-trips through JSON — a Map would come
// back from the cache as `{}` and silently blank every reading.
export type GpuDashboard = {
  byNode: Record<string, DashboardNode>;
  // Keyed by squeue %i notation. Aggregated across every node the job holds.
  byJob: Record<string, DashboardJobUsage>;
};

// ---------- capability probe ----------

// Whether a host serves the dashboard, for the lifetime of this process.
// Unlike requireHostInConfig's knownHosts, negatives are cached too: the
// overwhelming majority of clusters have no dashboard, and these lookups sit on
// a 10 s poll. Re-probing each tick would spend an SSH round trip per cluster
// per tick to re-learn the same "no" — the user can reload the extension (⌘R)
// if a dashboard appears mid-session.
const dashboardHosts = new Map<string, boolean>();

// The service answers on the login node's own loopback, so we never have to
// guess a hostname. Deriving one from `hostname -f` would not work anyway —
// some clusters return a bare short name — and hardcoding an alias would scope the
// feature to one site. `-k` because the cert is internal; the request never
// leaves the login node.
const NODES_URL = "https://localhost/api/nodes";
const JOBS_URL = "https://localhost/api/jobs";
const SENTINEL = "---GPUJOBS---";

// `|| true` keeps a curl failure (no such service, no curl, TLS refusal) from
// making the whole SSH command non-zero, which runSsh would raise as an
// SshError. Absence of a dashboard is an ordinary outcome, not an error.
const PROBE_CMD =
  `curl -sk --connect-timeout 2 --max-time 6 ${NODES_URL} || true; ` +
  `echo '${SENTINEL}'; ` +
  `curl -sk --connect-timeout 2 --max-time 6 ${JOBS_URL} || true`;

// Fetch live GPU telemetry for one cluster, or null if it has no dashboard.
//
// Never throws: a cluster without the service, with a different service on
// :443, or with a schema we no longer recognise all degrade to null, and every
// caller renders exactly what it renders today.
export async function fetchGpuDashboard(host: string): Promise<GpuDashboard | null> {
  if (dashboardHosts.get(host) === false) return null;
  let out: string;
  try {
    out = await runSsh(host, PROBE_CMD, { timeout: 12_000 });
  } catch {
    // A genuine SSH failure — don't record a verdict, the caller's own error
    // surface will report it and the next tick can retry.
    return null;
  }

  const idx = out.indexOf(SENTINEL);
  const nodesRaw = idx >= 0 ? out.slice(0, idx) : out;
  const jobsRaw = idx >= 0 ? out.slice(idx + SENTINEL.length) : "";

  const nodesJson = parseJson(nodesRaw);
  const rawNodes = asArray(nodesJson && (nodesJson as Record<string, unknown>).nodes);
  if (!rawNodes) {
    // Only a host that never answered is marked as having no dashboard. One
    // that worked before just had a bad reply (an HTML error page, an empty
    // body); the next tick tries again.
    if (dashboardHosts.get(host) !== true) dashboardHosts.set(host, false);
    return null;
  }
  dashboardHosts.set(host, true);

  const jobIdByNumeric = buildJobIdMap(parseJson(jobsRaw));
  const byNode: Record<string, DashboardNode> = {};
  for (const raw of rawNodes) {
    const node = parseNode(raw, jobIdByNumeric);
    if (node) byNode[node.name] = node;
  }
  return { byNode, byJob: aggregateByJob(byNode) };
}

// Every GPU one job holds, with the node each sits in, ordered node then index.
// The job detail pane renders these individually rather than using byJob's
// means: a job whose GPUs read 100/100/0/0 is a different problem from one
// reading 50/50/50/50, and the aggregate cannot tell them apart.
export function gpusForJob(dash: GpuDashboard, jobId: string): { node: string; gpu: DashboardGpu }[] {
  const out: { node: string; gpu: DashboardGpu }[] = [];
  for (const node of Object.values(dash.byNode)) {
    for (const gpu of node.gpus) {
      if (gpu.jobId === jobId) out.push({ node: node.name, gpu });
    }
  }
  return out.sort((a, b) => a.node.localeCompare(b.node) || a.gpu.index - b.gpu.index);
}

// ---------- parsing ----------

function parseNode(raw: unknown, jobIdByNumeric: Map<number, string>): DashboardNode | null {
  if (!isRecord(raw)) return null;
  const name = str(raw.name);
  if (!name) return null;

  const gpus: DashboardGpu[] = [];
  for (const g of asArray(raw.gpus) ?? []) {
    if (!isRecord(g)) continue;
    const index = num(g.index);
    if (index == null) continue;
    const numericJob = num(g.job_id);
    gpus.push({
      index,
      model: str(g.model) ?? "",
      util: num(g.util),
      memUsedMiB: num(g.mem_used_mib),
      memTotalMiB: num(g.mem_total_mib),
      tempC: num(g.temp_c),
      powerW: num(g.power_w),
      powerLimitW: num(g.power_limit_w),
      // Unallocated GPUs report job_id: null / user: null / procs: [].
      jobId: numericJob == null ? null : (jobIdByNumeric.get(numericJob) ?? String(numericJob)),
      user: str(g.user),
    });
  }
  gpus.sort((a, b) => a.index - b.index);

  const allocated = gpus.filter((g) => g.jobId != null);
  return {
    name,
    gpus,
    utilPct: mean(allocated.map((g) => g.util)),
    gpusAllocated: allocated.length,
    gpusTotal: gpus.length,
  };
}

// The dashboard reports each GPU's holder as a plain integer JobID. Our job
// lists key on squeue %i notation, and the two disagree for running array tasks
// exactly as they do in the AllocTRES join (see parseAllocTres in slurm.ts): a
// running task 6644_33 has its own underlying numeric JobID that %i never
// shows. /api/jobs carries array_job_id / array_task_id alongside the numeric
// job_id, so it is the translation table — and the reconstruction below is the
// same one the dashboard's own UI uses in static/app.js (renderJobs).
function buildJobIdMap(jobsJson: unknown): Map<number, string> {
  const map = new Map<number, string>();
  const rows = asArray(jobsJson && isRecord(jobsJson) ? jobsJson.jobs : null);
  for (const raw of rows ?? []) {
    if (!isRecord(raw)) continue;
    const numeric = num(raw.job_id);
    if (numeric == null) continue;
    const arrayJob = num(raw.array_job_id);
    const taskId = num(raw.array_task_id);
    // array_job_id is 0 (falsy), not null, for non-array jobs.
    map.set(numeric, arrayJob && taskId != null ? `${arrayJob}_${taskId}` : String(numeric));
  }
  return map;
}

// Roll per-GPU readings up per job, across every node the job holds. Both
// figures are means over the job's allocated GPUs — a 4-GPU job at 100/100/0/0
// reads 50%, which is the honest answer to "is this job using what it holds".
function aggregateByJob(byNode: Record<string, DashboardNode>): Record<string, DashboardJobUsage> {
  const acc = new Map<string, DashboardGpu[]>();
  for (const node of Object.values(byNode)) {
    for (const gpu of node.gpus) {
      if (!gpu.jobId) continue;
      const list = acc.get(gpu.jobId);
      if (list) list.push(gpu);
      else acc.set(gpu.jobId, [gpu]);
    }
  }

  const byJob: Record<string, DashboardJobUsage> = {};
  for (const [jobId, gpus] of acc) {
    byJob[jobId] = {
      jobId,
      gpuCount: gpus.length,
      utilPct: mean(gpus.map((g) => g.util)),
      memUsedMiB: mean(gpus.map((g) => g.memUsedMiB)),
      // Capacity is per GPU, not a sum: pairing a mean-used against a summed
      // total would understate every multi-GPU job's memory pressure.
      memTotalMiB: gpus.find((g) => g.memTotalMiB != null)?.memTotalMiB ?? null,
      model: gpus.find((g) => g.model)?.model ?? "",
    };
  }
  return byJob;
}

// ---------- tolerant accessors ----------
// Everything below treats the payload as untrusted: a key that vanishes or
// changes type yields null rather than a crash inside a Raycast render.

function parseJson(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function asArray(v: unknown): unknown[] | null {
  return Array.isArray(v) ? v : null;
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}

function mean(values: (number | null)[]): number | null {
  let sum = 0;
  let n = 0;
  for (const v of values) {
    if (v == null) continue;
    sum += v;
    n++;
  }
  return n ? sum / n : null;
}
