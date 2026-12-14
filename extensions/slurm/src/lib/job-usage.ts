// Live GPU usage (utilization + VRAM) for running jobs — the only live figures
// job lists show (CPU / RAM aren't the question for a GPU cluster's queue).
// Two sources, each covering a different slice:
//
//   1. GPU dashboard (gpu-dashboard.ts) — util + VRAM for *every* user's jobs,
//      on clusters that run one. Preferred.
//   2. `sstat` — `gres/gpuutil` / `gres/gpumem` per step, for your own GPU jobs
//      the dashboard doesn't cover. slurmd only answers it for the job's owner
//      ("Invalid user id" otherwise, even with PrivateData=none). It reports
//      VRAM in absolute terms only, so those jobs get "12 GB", not a percent.
//
// Returns a plain record (not a Map): callers hold it in useCachedPromise,
// whose cache round-trips through JSON.

import { runSsh } from "./ssh";
import { shellQuote } from "./shell";
import { fetchGpuDashboard } from "./gpu-dashboard";
import { gpuCountFromTres } from "./format";

export type JobUsage = {
  gpu: number | null; // % mean over the job's GPUs
  vram: number | null; // % of GPU memory, when capacity is known
  vramText: string | null; // "110/140 GB" or "110 GB"
};

export type UsageJob = {
  jobId: string; // squeue %i
  state: string;
  tres: string; // AllocTRES (or %b)
  user?: string; // undefined = yours (My Jobs)
};

export async function fetchJobUsage(host: string, jobs: UsageJob[], me: string): Promise<Record<string, JobUsage>> {
  const gpuJobs = jobs.filter((j) => j.state.toUpperCase().startsWith("RUNNING") && gpuCountFromTres(j.tres) > 0);
  if (!gpuJobs.length) return {};
  const dash = await fetchGpuDashboard(host);

  const out: Record<string, JobUsage> = {};
  for (const j of gpuJobs) {
    const d = dash?.byJob[j.jobId];
    if (!d) continue;
    out[j.jobId] = {
      gpu: d.utilPct,
      vram: d.memUsedMiB != null && d.memTotalMiB ? (d.memUsedMiB / d.memTotalMiB) * 100 : null,
      vramText: d.memUsedMiB != null ? `${gb(d.memUsedMiB)}${d.memTotalMiB ? `/${gb(d.memTotalMiB)}` : ""} GB` : null,
    };
  }

  const mine = gpuJobs.filter((j) => !out[j.jobId] && (j.user == null || j.user === me));
  if (mine.length) {
    const steps = await fetchSstat(
      host,
      mine.map((j) => j.jobId),
    );
    for (const j of mine) {
      const s = steps[j.jobId];
      if (!s || (s.gpuUtil == null && s.gpuMemMB == null)) continue;
      out[j.jobId] = { gpu: s.gpuUtil, vram: null, vramText: s.gpuMemMB != null ? `${gb(s.gpuMemMB)} GB` : null };
    }
  }
  return out;
}

// ---------- sstat ----------

type StepTotals = { gpuUtil: number | null; gpuMemMB: number | null };

export const SSTAT_FMT = "JobID,TRESUsageInTot";

async function fetchSstat(host: string, ids: string[]): Promise<Record<string, StepTotals>> {
  // `|| true`: an id that finished between squeue and sstat makes sstat exit
  // non-zero for the whole call; the other jobs' rows are still on stdout.
  const cmd = `sstat -a -n -P -j ${shellQuote(ids.join(","))} --format=${SSTAT_FMT} 2>/dev/null || true`;
  try {
    return parseSstat(await runSsh(host, cmd));
  } catch {
    return {};
  }
}

// "61937.batch|cpu=02:17:14,energy=0,gres/gpumem=110092M,gres/gpuutil=94,mem=1925220K,…"
// Summed over a job's steps (util: max); the `extern` step is skipped (its cpu field is
// garbage on some versions — e.g. "213503982334-14:25:51" — and it runs nothing).
export function parseSstat(out: string): Record<string, StepTotals> {
  const acc: Record<string, StepTotals> = {};
  for (const line of out.split("\n")) {
    const [stepId, tres] = line.trim().split("|");
    if (!stepId || !tres) continue;
    const dot = stepId.lastIndexOf(".");
    const jobId = dot < 0 ? stepId : stepId.slice(0, dot);
    const step = dot < 0 ? "" : stepId.slice(dot + 1);
    if (step === "extern") continue;
    const kv = Object.fromEntries(
      tres.split(",").map((p) => {
        const i = p.indexOf("=");
        return [p.slice(0, i), p.slice(i + 1)];
      }),
    );
    const t = (acc[jobId] ??= { gpuUtil: null, gpuMemMB: null });
    const gu = kv["gres/gpuutil"] != null ? Number(kv["gres/gpuutil"]) : NaN;
    if (Number.isFinite(gu)) t.gpuUtil = Math.max(t.gpuUtil ?? 0, gu);
    const gm = sizeMB(kv["gres/gpumem"]);
    if (gm != null) t.gpuMemMB = (t.gpuMemMB ?? 0) + gm;
  }
  return acc;
}

// ---------- units ----------

function sizeMB(v: string | undefined): number | null {
  const m = /^(\d+(?:\.\d+)?)([KMGT]?)$/i.exec((v ?? "").trim());
  if (!m) return null;
  const scale: Record<string, number> = { K: 1 / 1024, M: 1, G: 1024, T: 1024 * 1024, "": 1 / (1024 * 1024) };
  return Number(m[1]) * (scale[m[2].toUpperCase()] ?? 1);
}

function gb(mb: number): string {
  const g = mb / 1024;
  return g >= 10 ? `${Math.round(g)}` : `${Math.round(g * 10) / 10}`;
}
