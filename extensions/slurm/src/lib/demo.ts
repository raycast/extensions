/**
 * Demo mode for Raycast extension store screenshots.
 *
 * Toggle ON:
 *     touch ~/.raycast-slurm-demo
 *     then reload the extension in Raycast (⌘R) or restart `npm run dev`
 *
 * Toggle OFF:
 *     rm ~/.raycast-slurm-demo
 *     then reload the extension in Raycast (⌘R) or restart `npm run dev`
 *
 * (Env vars like RAYCAST_SLURM_DEMO=1 don't reach the extension worker —
 * Raycast spawns it from Raycast.app, not from the npm shell — so we use
 * a marker file instead. As a manual override, you can also flip
 * FORCE_DEMO below to true.)
 *
 * When DEMO_MODE is on:
 *   - SSH calls are intercepted in runSsh() and never touch the network
 *   - listHosts() returns two fictional clusters (phoenix, nimbus)
 *   - getActiveHosts() defaults to both demo hosts
 *
 * Mock data flows through the real parsers (parseJobRow, parseNodeLine,
 * tokenizeKv), so any drift in expected wire formats surfaces immediately.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { expandHostlist } from "./hostlist";
import type { Host } from "./ssh-config";
import type { MetricSample } from "./metrics";

const FORCE_DEMO = false; // flip to true for an unconditional override
const MARKER_FILE = path.join(os.homedir(), ".raycast-slurm-demo");

function detectDemoMode(): boolean {
  if (FORCE_DEMO) return true;
  if (process.env.RAYCAST_SLURM_DEMO === "1") return true;
  try {
    return fs.existsSync(MARKER_FILE);
  } catch {
    return false;
  }
}

export const DEMO_MODE = detectDemoMode();

// ---------- golden-fixture export hook (inert unless RAYCAST_SLURM_FIXTURE_LOG=1) ----------
// The macOS app's fixture exporter (github.com/p-koenig/slurmbar,
// scripts/export-fixtures.ts) drives the real lib functions in demo mode and needs
// both the exact wire input and the exact command string the lib issued, without
// re-deriving either. mockRunSsh appends them here. The same gate freezes the
// demo clock: jobDetail derives SubmitTime/StartTime/EndTime from Date.now(), so
// without this the exported fixtures would differ on every run.
const FIXTURE_LOG = process.env.RAYCAST_SLURM_FIXTURE_LOG === "1";
const FIXTURE_NOW_MS = 1_767_225_600_000; // 2026-01-01T00:00:00Z, fixed
export const mockCallLog: { host: string; cmd: string; out: string }[] = [];
function demoNow(): number {
  return FIXTURE_LOG ? FIXTURE_NOW_MS : Date.now();
}

export const DEMO_USER = "r.shaw";

export const DEMO_HOSTS: Host[] = [
  { name: "phoenix", hostName: "phoenix.hpc.example.edu", user: DEMO_USER },
  { name: "nimbus", hostName: "nimbus.hpc.example.edu", user: DEMO_USER },
];

export function isDemoHost(host: string): boolean {
  return DEMO_HOSTS.some((h) => h.name === host);
}

// ---------- types ----------

type MockJob = {
  jobId: string;
  partition: string;
  name: string;
  state: string;
  elapsed: string;
  timeLimit: string;
  nodes: string;
  cpus: string;
  reasonOrNodeList: string;
  user: string;
  tres: string; // AllocTRES, surfaces in the right-hand column of the job row
  dependency?: string; // squeue %E / scontrol Dependency=, e.g. "afterok:145812(unfulfilled)"
};

type MockNode = {
  name: string;
  state: string;
  partitions: string[];
  cpuLoad: number | null;
  cpuTot: number;
  cpuAlloc: number;
  realMemoryMB: number;
  freeMemoryMB: number;
  allocMemoryMB: number;
  gres?: string;
  gresUsed?: string;
  allocTres?: string;
  features?: string;
  reason?: string;
};

// ---------- phoenix: GPU cluster, 10 nodes ----------

// A pending job waiting in the shared `gpu` line. Keeps the queue deep enough
// that the job detail's queue strip and fairshare chart look like a real cluster.
function queued(jobId: string, user: string, name: string, gpus: number, reason = "Priority"): MockJob {
  return {
    jobId,
    partition: "gpu",
    name,
    state: "PENDING",
    elapsed: "0:00",
    timeLimit: "12:00:00",
    nodes: "1",
    cpus: String(8 * gpus),
    reasonOrNodeList: `(${reason})`,
    user,
    tres: `cpu=${8 * gpus},mem=${64 * gpus}G,node=1,gres/gpu=${gpus},gres/gpu:a100=${gpus}`,
  };
}

// Authored by hand so screenshots are deterministic. Mix of states/users/GPUs.
const PHOENIX_JOBS: MockJob[] = [
  // r.shaw's jobs
  {
    jobId: "145782",
    partition: "gpu-long",
    name: "train_llama_70b",
    state: "RUNNING",
    elapsed: "2-14:23:11",
    timeLimit: "7-00:00:00",
    nodes: "2",
    cpus: "192",
    reasonOrNodeList: "gpu[01-02]",
    user: DEMO_USER,
    tres: "cpu=192,mem=1280G,node=2,gres/gpu=14,gres/gpu:h100=14",
  },
  {
    jobId: "145789",
    partition: "gpu",
    name: "bert_finetune",
    state: "RUNNING",
    elapsed: "0:45:23",
    timeLimit: "12:00:00",
    nodes: "1",
    cpus: "16",
    reasonOrNodeList: "gpu07",
    user: DEMO_USER,
    tres: "cpu=16,mem=64G,node=1,gres/gpu=1,gres/gpu:a100=1",
  },
  {
    jobId: "145791",
    partition: "gpu",
    name: "vit_pretrain",
    state: "RUNNING",
    elapsed: "6:12:48",
    timeLimit: "1-00:00:00",
    nodes: "1",
    cpus: "32",
    reasonOrNodeList: "gpu04",
    user: DEMO_USER,
    tres: "cpu=32,mem=180G,node=1,gres/gpu=2,gres/gpu:h100=2",
  },
  {
    jobId: "145812",
    partition: "gpu-long",
    name: "sd3_finetune",
    state: "RUNNING",
    elapsed: "18:34:02",
    timeLimit: "3-00:00:00",
    nodes: "1",
    cpus: "48",
    reasonOrNodeList: "gpu08",
    user: DEMO_USER,
    tres: "cpu=48,mem=320G,node=1,gres/gpu=3,gres/gpu:a100=3",
  },
  {
    jobId: "145823",
    partition: "gpu",
    name: "llava_finetune",
    state: "RUNNING",
    elapsed: "2:14:35",
    timeLimit: "18:00:00",
    nodes: "1",
    cpus: "8",
    reasonOrNodeList: "gpu09",
    user: DEMO_USER,
    tres: "cpu=8,mem=80G,node=1,gres/gpu=1,gres/gpu:a100=1",
  },
  // A running array task: its `%i` keeps the "_7" suffix, but squeue keys its
  // AllocTRES under the reconstructed base_task notation — the case that used to
  // drop the GPU tag on the node drill-down (see gpu-tag-squeue-formats note).
  {
    jobId: "145843_7",
    partition: "gpu",
    name: "hp_sweep",
    state: "RUNNING",
    elapsed: "1:03:11",
    timeLimit: "8:00:00",
    nodes: "1",
    cpus: "8",
    reasonOrNodeList: "gpu09",
    user: DEMO_USER,
    tres: "cpu=8,mem=64G,node=1,gres/gpu=1,gres/gpu:a100=1",
  },
  {
    jobId: "145847",
    partition: "gpu",
    name: "diffusion_eval",
    state: "PENDING",
    elapsed: "0:00",
    timeLimit: "2:00:00",
    nodes: "1",
    cpus: "8",
    reasonOrNodeList: "(Resources)",
    user: DEMO_USER,
    tres: "cpu=8,mem=64G,node=1,gres/gpu=2,gres/gpu:a100=2",
  },
  {
    jobId: "145849",
    partition: "gpu",
    name: "sweep_lr_007",
    state: "PENDING",
    elapsed: "0:00",
    timeLimit: "6:00:00",
    nodes: "1",
    cpus: "4",
    reasonOrNodeList: "(Priority)",
    user: DEMO_USER,
    tres: "cpu=4,mem=32G,node=1,gres/gpu=1,gres/gpu:a100=1",
  },
  queued("145850", DEMO_USER, "sweep_lr_008", 1),
  // Waits for the sd3 finetune to finish: the job detail's "Waiting for" chart
  // and the list's "after 145812" chip.
  {
    jobId: "145853",
    partition: "gpu",
    name: "sd3_eval",
    state: "PENDING",
    elapsed: "0:00",
    timeLimit: "3:00:00",
    nodes: "1",
    cpus: "8",
    reasonOrNodeList: "(Dependency)",
    user: DEMO_USER,
    tres: "cpu=8,mem=64G,node=1,gres/gpu=1,gres/gpu:a100=1",
    dependency: "afterok:145812(unfulfilled)",
  },
  // A still-pending array, throttled to one task at a time: its `%i` is the
  // bracketed range `145851_[3-64%1]`. scontrol's job-id parser rejects that
  // syntax, so the detail view must drill down via the base array id 145851
  // (see scontrolJobId) — this fixture exercises that path end to end.
  {
    jobId: "145851_[3-64%1]",
    partition: "gpu",
    name: "grid_search",
    state: "PENDING",
    elapsed: "0:00",
    timeLimit: "4:00:00",
    nodes: "1",
    cpus: "8",
    reasonOrNodeList: "(JobArrayTaskLimit)",
    user: DEMO_USER,
    tres: "cpu=8,mem=64G,node=1,gres/gpu=1,gres/gpu:a100=1",
  },
  {
    jobId: "145855",
    partition: "debug",
    name: "model_export",
    state: "COMPLETING",
    elapsed: "0:08:42",
    timeLimit: "0:30:00",
    nodes: "1",
    cpus: "2",
    reasonOrNodeList: "gpu09",
    user: DEMO_USER,
    tres: "cpu=2,mem=16G,node=1,gres/gpu=1,gres/gpu:a100=1",
  },
  // other users
  {
    jobId: "145701",
    partition: "gpu-long",
    name: "train_dalle3",
    state: "RUNNING",
    elapsed: "3-08:14:22",
    timeLimit: "7-00:00:00",
    nodes: "1",
    cpus: "96",
    reasonOrNodeList: "gpu03",
    user: "alice.chen",
    tres: "cpu=96,mem=720G,node=1,gres/gpu=8,gres/gpu:h100=8",
  },
  {
    jobId: "145773",
    partition: "gpu",
    name: "qwen_dpo",
    state: "RUNNING",
    elapsed: "8:42:15",
    timeLimit: "2-00:00:00",
    nodes: "1",
    cpus: "32",
    reasonOrNodeList: "gpu01",
    user: "c.dubois",
    tres: "cpu=32,mem=200G,node=1,gres/gpu=1,gres/gpu:h100=1",
  },
  {
    jobId: "145840",
    partition: "gpu",
    name: "stable_video",
    state: "PENDING",
    elapsed: "0:00",
    timeLimit: "8:00:00",
    nodes: "1",
    cpus: "16",
    reasonOrNodeList: "(Resources)",
    user: "k.nakamura",
    tres: "cpu=16,mem=128G,node=1,gres/gpu=4,gres/gpu:h100=4",
  },
  queued("145834", "alice.chen", "dalle3_eval", 2),
  queued("145836", "a.okafor", "mamba_ablation", 1),
  queued("145841", "bob.park", "whisper_large", 4),
  queued("145844", "l.meyer", "graph_transformer", 2),
  queued("145846", "c.dubois", "qwen_dpo_v2", 1),
  queued("145852", "g.nikolov", "esm_embed", 1),
  queued("145848", "alice.chen", "dalle3_ablation", 1, "QOSMaxGRESPerUser"),
];

const PHOENIX_NODES: MockNode[] = [
  {
    name: "gpu01",
    state: "MIXED",
    partitions: ["gpu", "gpu-long"],
    cpuLoad: 72.4,
    cpuTot: 128,
    cpuAlloc: 96,
    realMemoryMB: 1015808,
    freeMemoryMB: 358400,
    allocMemoryMB: 655360,
    gres: "gpu:h100:8",
    gresUsed: "gpu:h100:8",
    allocTres: "cpu=96,mem=640G,gres/gpu=8",
    features: "h100,nvlink,sxm5",
  },
  {
    name: "gpu02",
    state: "MIXED",
    partitions: ["gpu", "gpu-long"],
    cpuLoad: 68.2,
    cpuTot: 128,
    cpuAlloc: 96,
    realMemoryMB: 1015808,
    freeMemoryMB: 409600,
    allocMemoryMB: 604160,
    gres: "gpu:h100:8",
    gresUsed: "gpu:h100:7",
    allocTres: "cpu=96,mem=600G,gres/gpu=7",
    features: "h100,nvlink,sxm5",
  },
  {
    name: "gpu03",
    state: "ALLOCATED",
    partitions: ["gpu", "gpu-long"],
    cpuLoad: 124.5,
    cpuTot: 128,
    cpuAlloc: 128,
    realMemoryMB: 1015808,
    freeMemoryMB: 204800,
    allocMemoryMB: 808960,
    gres: "gpu:h100:8",
    gresUsed: "gpu:h100:8",
    allocTres: "cpu=128,mem=800G,gres/gpu=8",
    features: "h100,nvlink,sxm5",
  },
  {
    name: "gpu04",
    state: "MIXED",
    partitions: ["gpu", "gpu-long"],
    cpuLoad: 15.8,
    cpuTot: 128,
    cpuAlloc: 32,
    realMemoryMB: 1015808,
    freeMemoryMB: 716800,
    allocMemoryMB: 296960,
    gres: "gpu:h100:8",
    gresUsed: "gpu:h100:2",
    allocTres: "cpu=32,mem=290G,gres/gpu=2",
    features: "h100,nvlink,sxm5",
  },
  {
    name: "gpu05",
    state: "IDLE",
    partitions: ["gpu", "gpu-long"],
    cpuLoad: 0.04,
    cpuTot: 128,
    cpuAlloc: 0,
    realMemoryMB: 1015808,
    freeMemoryMB: 1010688,
    allocMemoryMB: 0,
    gres: "gpu:h100:8",
    gresUsed: "gpu:h100:0",
    features: "h100,nvlink,sxm5",
  },
  {
    name: "gpu06",
    state: "DRAINED",
    partitions: ["gpu", "gpu-long"],
    cpuLoad: 0.01,
    cpuTot: 128,
    cpuAlloc: 0,
    realMemoryMB: 1015808,
    freeMemoryMB: 1015808,
    allocMemoryMB: 0,
    gres: "gpu:h100:8",
    gresUsed: "gpu:h100:0",
    features: "h100,nvlink,sxm5",
    reason: "kernel upgrade pending",
  },
  {
    name: "gpu07",
    state: "MIXED",
    partitions: ["debug", "gpu", "gpu-long"],
    cpuLoad: 14.2,
    cpuTot: 64,
    cpuAlloc: 16,
    realMemoryMB: 510976,
    freeMemoryMB: 358400,
    allocMemoryMB: 153600,
    gres: "gpu:a100:4",
    gresUsed: "gpu:a100:1",
    allocTres: "cpu=16,mem=150G,gres/gpu=1",
    features: "a100,nvlink",
  },
  {
    name: "gpu08",
    state: "MIXED",
    partitions: ["debug", "gpu", "gpu-long"],
    cpuLoad: 47.8,
    cpuTot: 64,
    cpuAlloc: 48,
    realMemoryMB: 510976,
    freeMemoryMB: 153600,
    allocMemoryMB: 358400,
    gres: "gpu:a100:4",
    gresUsed: "gpu:a100:3",
    allocTres: "cpu=48,mem=350G,gres/gpu=3",
    features: "a100,nvlink",
  },
  {
    name: "gpu09",
    state: "MIXED",
    partitions: ["debug", "gpu", "gpu-long"],
    cpuLoad: 8.4,
    cpuTot: 64,
    cpuAlloc: 8,
    realMemoryMB: 510976,
    freeMemoryMB: 409600,
    allocMemoryMB: 102400,
    gres: "gpu:a100:4",
    gresUsed: "gpu:a100:2",
    allocTres: "cpu=8,mem=100G,gres/gpu=2",
    features: "a100,nvlink",
  },
  {
    name: "gpu10",
    state: "DOWN",
    partitions: ["debug", "gpu", "gpu-long"],
    cpuLoad: null,
    cpuTot: 64,
    cpuAlloc: 0,
    realMemoryMB: 510976,
    freeMemoryMB: 510976,
    allocMemoryMB: 0,
    gres: "gpu:a100:4",
    gresUsed: "gpu:a100:0",
    features: "a100,nvlink",
    reason: "hardware fault GPU0",
  },
];

// ---------- nimbus: mixed CPU/GPU cluster, 10 nodes ----------

const NIMBUS_JOBS: MockJob[] = [
  // r.shaw's jobs
  {
    jobId: "92341",
    partition: "cpu",
    name: "data_preprocess",
    state: "RUNNING",
    elapsed: "1:23:45",
    timeLimit: "4:00:00",
    nodes: "1",
    cpus: "32",
    reasonOrNodeList: "cpu03",
    user: DEMO_USER,
    tres: "cpu=32,mem=128G,node=1",
  },
  {
    jobId: "92347",
    partition: "gpu",
    name: "hp_search_run3",
    state: "RUNNING",
    elapsed: "4:08:12",
    timeLimit: "12:00:00",
    nodes: "1",
    cpus: "16",
    reasonOrNodeList: "gpu02",
    user: DEMO_USER,
    tres: "cpu=16,mem=64G,node=1,gres/gpu=1,gres/gpu:l40s=1",
  },
  {
    jobId: "92352",
    partition: "cpu",
    name: "evaluate_baselines",
    state: "RUNNING",
    elapsed: "0:34:18",
    timeLimit: "2:00:00",
    nodes: "1",
    cpus: "16",
    reasonOrNodeList: "cpu04",
    user: DEMO_USER,
    tres: "cpu=16,mem=64G,node=1",
  },
  {
    jobId: "92358",
    partition: "cpu-long",
    name: "build_index",
    state: "PENDING",
    elapsed: "0:00",
    timeLimit: "1-00:00:00",
    nodes: "1",
    cpus: "48",
    reasonOrNodeList: "(AssocMaxJobsLimit)",
    user: DEMO_USER,
    tres: "cpu=48,mem=192G,node=1",
  },
  {
    jobId: "92361",
    partition: "gpu",
    name: "notebook",
    state: "RUNNING",
    elapsed: "2:18:42",
    timeLimit: "8:00:00",
    nodes: "1",
    cpus: "4",
    reasonOrNodeList: "gpu04",
    user: DEMO_USER,
    tres: "cpu=4,mem=32G,node=1,gres/gpu=1,gres/gpu:l40s=1",
  },
  // other users
  {
    jobId: "92301",
    partition: "cpu-long",
    name: "sim_climate",
    state: "RUNNING",
    elapsed: "14:23:01",
    timeLimit: "1-00:00:00",
    nodes: "1",
    cpus: "48",
    reasonOrNodeList: "cpu01",
    user: "alice.chen",
    tres: "cpu=48,mem=192G,node=1",
  },
  {
    jobId: "92312",
    partition: "cpu",
    name: "geno_align",
    state: "RUNNING",
    elapsed: "3:42:18",
    timeLimit: "8:00:00",
    nodes: "1",
    cpus: "32",
    reasonOrNodeList: "cpu02",
    user: "bob.park",
    tres: "cpu=32,mem=128G,node=1",
  },
  {
    jobId: "92318",
    partition: "gpu",
    name: "tabular_train",
    state: "RUNNING",
    elapsed: "6:12:48",
    timeLimit: "12:00:00",
    nodes: "1",
    cpus: "16",
    reasonOrNodeList: "gpu01",
    user: "c.dubois",
    tres: "cpu=16,mem=96G,node=1,gres/gpu=2,gres/gpu:l40s=2",
  },
  {
    jobId: "92335",
    partition: "gpu",
    name: "cv_baseline",
    state: "RUNNING",
    elapsed: "2:14:08",
    timeLimit: "6:00:00",
    nodes: "1",
    cpus: "8",
    reasonOrNodeList: "gpu03",
    user: "g.nikolov",
    tres: "cpu=8,mem=48G,node=1,gres/gpu=1,gres/gpu:l40s=1",
  },
  {
    jobId: "92355",
    partition: "gpu",
    name: "tts_finetune",
    state: "PENDING",
    elapsed: "0:00",
    timeLimit: "4:00:00",
    nodes: "1",
    cpus: "8",
    reasonOrNodeList: "(Resources)",
    user: "k.nakamura",
    tres: "cpu=8,mem=48G,node=1,gres/gpu=1,gres/gpu:l40s=1",
  },
];

const NIMBUS_NODES: MockNode[] = [
  {
    name: "cpu01",
    state: "ALLOCATED",
    partitions: ["cpu", "cpu-long"],
    cpuLoad: 47.8,
    cpuTot: 64,
    cpuAlloc: 48,
    realMemoryMB: 257024,
    freeMemoryMB: 51200,
    allocMemoryMB: 196608,
    allocTres: "cpu=48,mem=192G",
    features: "epyc,zen4",
  },
  {
    name: "cpu02",
    state: "MIXED",
    partitions: ["cpu", "cpu-long"],
    cpuLoad: 31.4,
    cpuTot: 64,
    cpuAlloc: 32,
    realMemoryMB: 257024,
    freeMemoryMB: 128000,
    allocMemoryMB: 131072,
    allocTres: "cpu=32,mem=128G",
    features: "epyc,zen4",
  },
  {
    name: "cpu03",
    state: "MIXED",
    partitions: ["cpu", "cpu-long"],
    cpuLoad: 28.9,
    cpuTot: 64,
    cpuAlloc: 32,
    realMemoryMB: 257024,
    freeMemoryMB: 124928,
    allocMemoryMB: 131072,
    allocTres: "cpu=32,mem=128G",
    features: "epyc,zen4",
  },
  {
    name: "cpu04",
    state: "MIXED",
    partitions: ["cpu", "cpu-long"],
    cpuLoad: 15.8,
    cpuTot: 64,
    cpuAlloc: 16,
    realMemoryMB: 257024,
    freeMemoryMB: 191488,
    allocMemoryMB: 65536,
    allocTres: "cpu=16,mem=64G",
    features: "epyc,zen4",
  },
  {
    name: "cpu05",
    state: "DRAINED",
    partitions: ["cpu", "cpu-long"],
    cpuLoad: 0.01,
    cpuTot: 64,
    cpuAlloc: 0,
    realMemoryMB: 257024,
    freeMemoryMB: 257024,
    allocMemoryMB: 0,
    features: "epyc,zen4",
    reason: "scheduled maintenance",
  },
  {
    name: "gpu01",
    state: "ALLOCATED",
    partitions: ["gpu"],
    cpuLoad: 14.2,
    cpuTot: 32,
    cpuAlloc: 16,
    realMemoryMB: 257024,
    freeMemoryMB: 158720,
    allocMemoryMB: 98304,
    gres: "gpu:l40s:2",
    gresUsed: "gpu:l40s:2",
    allocTres: "cpu=16,mem=96G,gres/gpu=2",
    features: "l40s,ada",
  },
  {
    name: "gpu02",
    state: "MIXED",
    partitions: ["gpu"],
    cpuLoad: 12.4,
    cpuTot: 32,
    cpuAlloc: 16,
    realMemoryMB: 257024,
    freeMemoryMB: 191488,
    allocMemoryMB: 65536,
    gres: "gpu:l40s:2",
    gresUsed: "gpu:l40s:1",
    allocTres: "cpu=16,mem=64G,gres/gpu=1",
    features: "l40s,ada",
  },
  {
    name: "gpu03",
    state: "MIXED",
    partitions: ["gpu"],
    cpuLoad: 6.8,
    cpuTot: 32,
    cpuAlloc: 8,
    realMemoryMB: 257024,
    freeMemoryMB: 207872,
    allocMemoryMB: 49152,
    gres: "gpu:l40s:2",
    gresUsed: "gpu:l40s:1",
    allocTres: "cpu=8,mem=48G,gres/gpu=1",
    features: "l40s,ada",
  },
  {
    name: "gpu04",
    state: "MIXED",
    partitions: ["gpu"],
    cpuLoad: 3.6,
    cpuTot: 32,
    cpuAlloc: 4,
    realMemoryMB: 257024,
    freeMemoryMB: 224256,
    allocMemoryMB: 32768,
    gres: "gpu:l40s:2",
    gresUsed: "gpu:l40s:1",
    allocTres: "cpu=4,mem=32G,gres/gpu=1",
    features: "l40s,ada",
  },
  {
    name: "gpu05",
    state: "IDLE",
    partitions: ["gpu"],
    cpuLoad: 0.03,
    cpuTot: 32,
    cpuAlloc: 0,
    realMemoryMB: 257024,
    freeMemoryMB: 256512,
    allocMemoryMB: 0,
    gres: "gpu:l40s:2",
    gresUsed: "gpu:l40s:0",
    features: "l40s,ada",
  },
];

// ---------- rendering ----------

function jobToMineRow(j: MockJob): string {
  // squeue -o "%i|%P|%j|%T|%M|%l|%D|%C|%R|%b"
  // The 10th field (%b = BatchFeatures) gets overridden by parseAllocTres downstream,
  // so we just put "(null)" — same as real Slurm output when no features are requested.
  return [
    j.jobId,
    j.partition,
    j.name,
    j.state,
    j.elapsed,
    j.timeLimit,
    j.nodes,
    j.cpus,
    j.reasonOrNodeList,
    "(null)",
  ].join("|");
}

function jobToAllRow(j: MockJob): string {
  // squeue -o "%i|%P|%j|%T|%M|%l|%D|%C|%R|%u|%b"
  return [
    j.jobId,
    j.partition,
    j.name,
    j.state,
    j.elapsed,
    j.timeLimit,
    j.nodes,
    j.cpus,
    j.reasonOrNodeList,
    j.user,
    "(null)",
  ].join("|");
}

// Split a mock job id into the (ArrayJobID, ArrayTaskID) columns real squeue
// prints for `-O ArrayJobID,ArrayTaskID`, which parseAllocTres rebuilds the `%i`
// key from: a running array task "145860_7" → ["145860", "7"], a pending range
// "145860_[8-20%2]" → ["145860", "8-20%2"], a plain job "145789" →
// ["145789", "N/A"].
function jobIdToArrayCols(jobId: string): [string, string] {
  const running = /^(\d+)_(\d+)$/.exec(jobId);
  if (running) return [running[1], running[2]];
  const range = /^(\d+)_\[(.+)\]$/.exec(jobId);
  if (range) return [range[1], range[2]];
  return [jobId, "N/A"];
}

function jobToAllocRow(j: MockJob): string {
  // squeue -O "ArrayJobID:24,ArrayTaskID:24,tres-alloc:512" — fixed-width columns
  // (widths must match ALLOC_JOBID_WIDTH / ALLOC_TASKID_WIDTH in slurm.ts).
  const [arrayJobId, arrayTaskId] = jobIdToArrayCols(j.jobId);
  return arrayJobId.padEnd(24) + arrayTaskId.padEnd(24) + j.tres;
}

function nodeToLine(n: MockNode): string {
  const parts: string[] = [
    `NodeName=${n.name}`,
    `State=${n.state}`,
    `Partitions=${n.partitions.join(",")}`,
    `CPULoad=${n.cpuLoad === null ? "N/A" : n.cpuLoad.toFixed(2)}`,
    `CPUTot=${n.cpuTot}`,
    `CPUAlloc=${n.cpuAlloc}`,
    `RealMemory=${n.realMemoryMB}`,
    `FreeMem=${n.freeMemoryMB}`,
    `AllocMem=${n.allocMemoryMB}`,
  ];
  if (n.gres) parts.push(`Gres=${n.gres}`);
  if (n.gresUsed) parts.push(`GresUsed=${n.gresUsed}`);
  if (n.allocTres) parts.push(`AllocTRES=${n.allocTres}`);
  if (n.features) parts.push(`AvailableFeatures=${n.features}`);
  parts.push(`Reason="${n.reason ?? "None"}"`);
  return parts.join(" ");
}

// ---------- GPU dashboard ----------
// phoenix serves the cluster-side dashboard, nimbus deliberately does not, so
// demo mode exercises both the live-telemetry path and the allocation-only
// fallback every other cluster takes. The JSON below is assembled to the same
// shape the real service emits and goes through the real parser in
// gpu-dashboard.ts, so any drift there surfaces here first.
const DASHBOARD_HOST = "phoenix";

// Utilization has to be byte-stable across runs (screenshots, golden fixtures),
// so it is hashed from the job id and GPU index rather than drawn at random.
function demoUtil(seed: string, lo: number, hi: number): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return lo + (h % (hi - lo + 1));
}

function demoGpuTotal(gres: string | undefined): number {
  const m = /gpu:(?:[^:,]+:)?(\d+)/.exec(gres ?? "");
  return m ? Number(m[1]) : 0;
}

function demoGpuModel(gres: string | undefined): string {
  const m = /gpu:([^:,\d][^:,]*):\d+/.exec(gres ?? "");
  return m ? m[1] : "gpu";
}

function demoJobGpus(tres: string): number {
  const m = /gres\/gpu=(\d+)/.exec(tres);
  return m ? Number(m[1]) : 0;
}

// Hand each node's GPUs out to the running jobs allocated on it, in job order,
// then leave the remainder unallocated (job_id / user null, as the real service
// reports them) so the "allocated-only mean" path has something to exclude.
function buildDashboardNode(node: MockNode, jobs: MockJob[]): Record<string, unknown> {
  const total = demoGpuTotal(node.gres);
  const model = demoGpuModel(node.gres);
  const memTotal = 81559;
  const gpus: Record<string, unknown>[] = [];

  let index = 0;
  for (const j of jobs) {
    const jobNodes = expandHostlist(j.reasonOrNodeList);
    if (!jobNodes.includes(node.name)) continue;
    const share = Math.max(1, Math.round(demoJobGpus(j.tres) / Math.max(1, jobNodes.length)));
    for (let k = 0; k < share && index < total; k++, index++) {
      const util = demoUtil(`${j.jobId}:${index}`, 41, 100);
      gpus.push({
        index,
        model: `NVIDIA ${model.toUpperCase()}`,
        util,
        // VRAM drawn independently of utilization, so the two never read as
        // copies of one another.
        mem_used_mib: Math.round((memTotal * demoUtil(`vram:${j.jobId}:${index}`, 10, 97)) / 100 / 8) * 8,
        mem_total_mib: memTotal,
        temp_c: demoUtil(`t${j.jobId}:${index}`, 48, 79),
        power_w: demoUtil(`p${j.jobId}:${index}`, 210, 690),
        power_limit_w: 700,
        procs: [{ pid: String(3_600_000 + index), user: j.user, mem_mib: 4096 }],
        job_id: dashboardNumericId(j.jobId),
        job_name: j.name,
        user: j.user,
      });
    }
  }
  for (; index < total; index++) {
    gpus.push({
      index,
      model: `NVIDIA ${model.toUpperCase()}`,
      util: 0,
      mem_used_mib: 0,
      mem_total_mib: memTotal,
      temp_c: 31,
      power_w: 74,
      power_limit_w: 700,
      procs: [],
      job_id: null,
      job_name: null,
      user: null,
    });
  }

  return {
    name: node.name,
    state: node.state.toLowerCase(),
    partitions: node.partitions,
    gpu_model: demoGpuModel(node.gres),
    gpu_count: total,
    cpus_alloc: node.cpuAlloc,
    cpus_total: node.cpuTot,
    cpu_load: node.cpuLoad,
    mem_total_mib: node.realMemoryMB,
    mem_alloc_mib: node.allocMemoryMB,
    mem_free_mib: node.freeMemoryMB,
    gpus,
    reachable: true,
  };
}

// The dashboard attributes each GPU to a plain integer JobID — which for a
// running array task is the task's own underlying id, not the `%i` notation.
// Mirroring that here is what keeps the translation in buildJobIdMap under test:
// if it ever stopped working, phoenix's array tasks would show no telemetry.
function dashboardNumericId(jobId: string): number {
  const [arrayJobId, arrayTaskId] = jobIdToArrayCols(jobId);
  if (/^\d+$/.test(arrayTaskId)) return Number(arrayJobId) + 900 + Number(arrayTaskId);
  return Number(arrayJobId);
}

function buildDashboardResponse(host: string): string {
  // Other clusters have no such service; curl writes nothing and exits non-zero,
  // which the `|| true` in PROBE_CMD swallows.
  if (host !== DASHBOARD_HOST) return `\n---GPUJOBS---\n\n`;

  const running = jobsForHost(host).filter((j) => j.state === "RUNNING");
  const nodes = nodesForHost(host)
    .filter((n) => demoGpuTotal(n.gres) > 0)
    .map((n) => buildDashboardNode(n, running));

  const jobs = running
    .filter((j) => demoJobGpus(j.tres) > 0)
    .map((j) => {
      const [arrayJobId, arrayTaskId] = jobIdToArrayCols(j.jobId);
      const isTask = /^\d+$/.test(arrayTaskId);
      return {
        job_id: dashboardNumericId(j.jobId),
        name: j.name,
        user: j.user,
        partition: j.partition,
        state: j.state,
        cpus: Number(j.cpus) || 0,
        gpus: demoJobGpus(j.tres),
        nodes: j.reasonOrNodeList,
        // 0, not null, for non-array jobs — matching the real payload, which is
        // why buildJobIdMap tests it for falsiness.
        array_job_id: isTask ? Number(arrayJobId) : 0,
        array_task_id: isTask ? Number(arrayTaskId) : null,
        array_task_string: isTask ? "" : arrayTaskId === "N/A" ? "" : arrayTaskId,
      };
    });

  const nodesJson = JSON.stringify({ nodes, summary: { nodes: nodes.length }, error: null, ts: FIXTURE_NOW_MS });
  const jobsJson = JSON.stringify({ jobs, summary: { jobs: jobs.length }, error: null, ts: FIXTURE_NOW_MS });
  return `${nodesJson}\n---GPUJOBS---\n${jobsJson}\n`;
}

function buildMyResponse(jobs: MockJob[], user: string): string {
  const mine = jobs.filter((j) => j.user === user);
  const primary = mine.map(jobToMineRow).join("\n");
  const alloc = mine.map(jobToAllocRow).join("\n");
  return `${primary}\n---ALLOC---\n${alloc}\n`;
}

function buildAllResponse(jobs: MockJob[]): string {
  const primary = jobs.map(jobToAllRow).join("\n");
  const alloc = jobs.map(jobToAllocRow).join("\n");
  return `${primary}\n---ALLOC---\n${alloc}\n`;
}

// Two blocks mirroring listNodeJobs:
//   primary:      squeue -w <node> -t RUNNING -o "%i|%u|%j|%P|%M|%l|%D|%C|%b"
//   ---ALLOC---   squeue -O tres-alloc — full AllocTRES, since these are running
// Real Slurm resolves `-w` against each job's allocation, so we expand the mock
// nodelists ("gpu[01-02]") the same way the node list does.
function buildNodeJobsResponse(jobs: MockJob[], node: string): string {
  const on = jobs.filter((j) => j.state === "RUNNING" && expandHostlist(j.reasonOrNodeList).includes(node));
  const primary = on.map((j) =>
    [j.jobId, j.user, j.name, j.partition, j.elapsed, j.timeLimit, j.nodes, j.cpus, tresGpu(j.tres)].join("|"),
  );
  const alloc = on.map(jobToAllocRow);
  return `${primary.join("\n")}\n---ALLOC---\n${alloc.join("\n")}\n`;
}

function tresMem(tres: string): string {
  const m = /(?:^|,)mem=([^,]+)/.exec(tres);
  return m ? m[1] : "0";
}

function tresGpu(tres: string): string {
  const m = /gres\/gpu:[^,]+/.exec(tres);
  return m ? m[0] : "";
}

function buildNodesResponse(nodes: MockNode[]): string {
  return nodes.map(nodeToLine).join("\n") + "\n";
}

// ---------- per-host lookup ----------

function jobsForHost(host: string): MockJob[] {
  if (host === "phoenix") return PHOENIX_JOBS;
  if (host === "nimbus") return NIMBUS_JOBS;
  return [];
}

function nodesForHost(host: string): MockNode[] {
  if (host === "phoenix") return PHOENIX_NODES;
  if (host === "nimbus") return NIMBUS_NODES;
  return [];
}

// Local "YYYY-MM-DDTHH:MM:SS" — the format real scontrol emits and parseSlurmDateTime expects.
function slurmIso(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function durationSeconds(v: string): number {
  // Demo durations are well-formed ("0:45:23", "3-08:14:22"); fall back to 0.
  const dash = v.split("-");
  let days = 0;
  let rest = v;
  if (dash.length === 2) {
    days = Number(dash[0]);
    rest = dash[1];
  }
  const parts = rest.split(":").map(Number);
  const [h, m, s] = parts.length === 3 ? parts : [0, parts[0] ?? 0, parts[1] ?? 0];
  return days * 86_400 + h * 3600 + m * 60 + s;
}

function jobDetail(host: string, jobId: string): string {
  const jobs = jobsForHost(host);
  // Real `scontrol show job <id>` accepts a plain/running id or the base array
  // id — never squeue's bracketed `%i` (scontrolJobId strips it first). Mirror
  // that: try an exact fixture match, then fall back to matching on the base
  // array id so a pending array resolves via its base (145851_[3-64%1] → 145851).
  const j = jobs.find((x) => x.jobId === jobId) ?? jobs.find((x) => jobIdToArrayCols(x.jobId)[0] === jobId);
  if (!j) return `JobId=${jobId} JobState=NOT_FOUND Reason=Job_not_found`;
  const [arrayJobId, arrayTaskId] = jobIdToArrayCols(j.jobId);
  const isArray = arrayTaskId !== "N/A";
  // scontrol reports the base id in JobId and the array shape separately.
  const displayJobId = isArray ? arrayJobId : j.jobId;
  const arrayLine = isArray ? `   ArrayJobId=${arrayJobId} ArrayTaskId=${arrayTaskId}\n` : "";
  // Derive timestamps from the job's elapsed / limit so the detail view's
  // elapsed / remaining / progress stay internally consistent (and tick live).
  const now = demoNow();
  const pending = j.state === "PENDING";
  const running = j.state === "RUNNING";
  const startMs = now - durationSeconds(j.elapsed) * 1000;
  // Running jobs report a projected EndTime (start + limit); finished/completing
  // jobs report the actual end (≈ now in the demo).
  const endMs = running ? startMs + durationSeconds(j.timeLimit) * 1000 : now;
  // Real Slurm leaves a pending job's StartTime "Unknown" until the scheduler
  // estimates it; give the demo a near-future estimate so the Schedule view has
  // something to show.
  const startTime = pending ? slurmIso(now + 40 * 60_000) : slurmIso(startMs);
  const endTime = pending ? "Unknown" : slurmIso(endMs);
  const submitMs = pending ? now - 5 * 60_000 : startMs - 3 * 60_000;
  return [
    `JobId=${displayJobId} JobName=${j.name}`,
    arrayLine + `   UserId=${j.user}(1000) GroupId=${j.user}(1000) MCS_label=N/A`,
    `   Priority=4294901758 Nice=0 Account=research QOS=normal`,
    `   JobState=${j.state} Reason=${pending ? j.reasonOrNodeList.replace(/[()]/g, "") : "None"} Dependency=${j.dependency ?? "(null)"}`,
    `   Requeue=1 Restarts=0 BatchFlag=1 Reboot=0 ExitCode=0:0`,
    `   RunTime=${j.elapsed} TimeLimit=${j.timeLimit} TimeMin=N/A`,
    `   SubmitTime=${slurmIso(submitMs)} EligibleTime=${slurmIso(submitMs)}`,
    `   StartTime=${startTime} EndTime=${endTime}`,
    `   Partition=${j.partition} AllocNode:Sid=login01:48291`,
    `   NodeList=${pending ? "(null)" : j.reasonOrNodeList}`,
    `   NumNodes=${j.nodes} NumCPUs=${j.cpus} NumTasks=${j.nodes} CPUs/Task=1`,
    // Real scontrol exposes ReqTRES (always) and AllocTRES (empty until the job
    // is allocated), not a plain "TRES" field.
    `   ReqTRES=${j.tres}`,
    `   AllocTRES=${pending ? "" : j.tres}`,
    `   Command=/home/${j.user}/scripts/${j.name}.sh`,
    `   WorkDir=/home/${j.user}/projects/${j.name}`,
    `   StdErr=/home/${j.user}/logs/${j.name}-${displayJobId}.err`,
    `   StdOut=/home/${j.user}/logs/${j.name}-${displayJobId}.out`,
  ].join("\n");
}

// ---------- live utilization (fixed values) ----------

// nvidia-smi-style model names + VRAM for the GPU types used in the fixtures.
const GPU_SPECS: Record<string, { name: string; totalMiB: number }> = {
  h100: { name: "NVIDIA H100 80GB HBM3", totalMiB: 81559 },
  a100: { name: "NVIDIA A100-SXM4-80GB", totalMiB: 81920 },
  l40s: { name: "NVIDIA L40S", totalMiB: 46068 },
};

// Fixed per-index utilization figures so the demo Utilization pane shows a
// believable mixed picture without streaming anything.
const GPU_UTIL = [94, 88, 97, 91, 86, 96, 90, 93];
const GPU_MEM_PCT = [78, 71, 84, 69, 75, 81, 66, 73];

// One synthetic metrics tick for an owned demo job, derived from its TRES (GPU
// count + model). The caller stamps `t`; values are constant per job/GPU index.
export function mockMetricSample(host: string, jobId: string): MetricSample | null {
  const j = jobsForHost(host).find((x) => x.jobId === jobId && x.user === DEMO_USER);
  if (!j || j.state !== "RUNNING") return null;
  const count = Number(/gres\/gpu=(\d+)/.exec(j.tres)?.[1] ?? 0);
  const model = /gres\/gpu:([^=,]+)=/.exec(j.tres)?.[1] ?? "";
  const spec = GPU_SPECS[model] ?? { name: model.toUpperCase() || "GPU", totalMiB: 81920 };
  const gpus = Array.from({ length: count }, (_, i) => ({
    index: i,
    name: spec.name,
    util: GPU_UTIL[i % GPU_UTIL.length],
    memPct: GPU_MEM_PCT[i % GPU_MEM_PCT.length],
    memTotalMiB: spec.totalMiB,
  }));
  // CPU-only jobs run hotter on CPU; GPU jobs are mostly dataloader-bound.
  return { t: Date.now(), gpus, cpu: count > 0 ? 62 : 87, ram: 54 };
}

// ---------- queue snapshot ----------

// Mirrors queue.ts queueSnapshotCmd: sshare rows, then ---QPEND--- pending
// (scheduler order), optional ---QRUN--- running, optional ---QPRIO--- sprio.
// Fairshare is derived from the username so it's stable across runs; demo
// priority = fairshare term + a small age term, which is exactly what the real
// cluster's multifactor config produces when QOS/partition weights are flat.
const DEMO_FS_WEIGHT = 100_000;

function demoFairshare(user: string): number {
  if (user === DEMO_USER) return 0.184;
  return demoUtil(`fs:${user}`, 20, 900) / 1000;
}

function demoAccount(user: string): string {
  return user === DEMO_USER ? "ml-group" : `proj-${user.split(/[._]/)[0]}`;
}

function buildQueueResponse(host: string, cmd: string): string {
  const jobs = jobsForHost(host);
  const now = demoNow();
  const users = [...new Set([...jobs.map((j) => j.user), "a.okafor", "l.meyer"])];
  // sshare -o Account,User,FairShare: an indented account (parent) row with an
  // empty User first, as real sshare prints, then one row per association.
  const share = [
    "root||1.000000",
    " demo-lab||0.500000",
    ...users.map((u) => `  ${demoAccount(u)}|${u}|${demoFairshare(u).toFixed(6)}`),
  ];

  const pend = jobs
    .filter((j) => j.state === "PENDING")
    .map((j, i) => {
      const reason = j.reasonOrNodeList.replace(/[()]/g, "");
      const age = 40 + ((i * 37) % 200);
      // Every third job runs under a second QoS with its own priority boost, so
      // the fairshare chart's mixed-QoS path stays exercised.
      const qos = i % 3 === 2 ? "high" : "normal";
      const priority = Math.round(demoFairshare(j.user) * DEMO_FS_WEIGHT) + age + (qos === "high" ? 5000 : 0);
      return { j, reason, age, priority, qos };
    })
    .sort((a, b) => b.priority - a.priority || a.j.jobId.localeCompare(b.j.jobId));
  const running = jobs.filter((j) => j.state === "RUNNING");
  const runEnd = (j: MockJob) => now + (durationSeconds(j.timeLimit) - durationSeconds(j.elapsed)) * 1000;

  // Estimated starts spread over the next day in priority order, per partition,
  // with one backfill case (the 5th job in line fits a gap and starts earlier)
  // so the queue strip shows that order and start can disagree.
  const START_MIN = [25, 70, 160, 185, 40, 270, 418, 577, 690, 820, 1010, 1240];
  const rankInPart = new Map<string, number>();
  const pendRows = pend.map(({ j, reason, priority, qos }, i) => {
    const competing = reason === "Priority" || reason === "Resources";
    const rank = competing ? (rankInPart.get(j.partition) ?? 0) : -1;
    if (competing) rankInPart.set(j.partition, rank + 1);
    const donor = running.filter((r) => r.partition === j.partition).sort((a, b) => runEnd(a) - runEnd(b))[i % 2];
    const start = competing ? slurmIso(now + (START_MIN[rank] ?? 1440 + rank * 60) * 60_000) : "N/A";
    const sched = competing && donor ? donor.reasonOrNodeList : "(null)";
    return [
      j.jobId,
      j.user,
      j.partition,
      j.name,
      priority,
      reason,
      start,
      sched,
      j.dependency ?? "(null)",
      tresGpu(j.tres) || "N/A",
      demoAccount(j.user),
      qos,
    ].join("|");
  });

  const out = [...share, "---QPEND---", ...pendRows];
  if (cmd.includes("---QRUN---")) {
    out.push(
      "---QRUN---",
      ...running.map((j) =>
        [
          j.jobId,
          j.user,
          j.name,
          j.partition,
          slurmIso(runEnd(j)),
          j.reasonOrNodeList,
          tresGpu(j.tres) || "N/A",
          slurmIso(now - durationSeconds(j.elapsed) * 1000),
        ].join("|"),
      ),
    );
  }
  // sprio for every eligible pending job (as real sprio: Dependency/held jobs
  // have no row). Columns: id|total|age|fairshare|qos|partition|jobsize|nice.
  if (cmd.includes("---QPRIO---")) {
    out.push("---QPRIO---");
    for (const p of pend) {
      if (p.reason !== "Priority" && p.reason !== "Resources") continue;
      const qosPts = p.qos === "high" ? 5000 : 0;
      out.push([p.j.jobId, p.priority, p.age, p.priority - p.age - qosPts, qosPts, 0, 0, 0].join("|"));
    }
  }
  return out.join("\n") + "\n";
}

// ---------- sstat (job-usage.ts) ----------

// One `<id>.batch|cpu=…,mem=…K[,gres/gpuutil=…,gres/gpumem=…M]` row per
// requested running job, plus an `.extern` row with the garbage cpu value real
// clusters print (the parser must skip it). CPU time grows with wall time so
// the delta-based CPU % stays stable across polls.
function buildSstatResponse(host: string, cmd: string): string {
  const m = /-j\s+'?([^'\s]+)'?/.exec(cmd);
  const ids = new Set((m ? m[1] : "").split(","));
  const now = demoNow();
  const rows: string[] = [];
  for (const j of jobsForHost(host)) {
    if (j.state !== "RUNNING" || !ids.has(j.jobId)) continue;
    const cpus = Number(j.cpus) || 1;
    const cpuFrac = demoUtil(`cpu:${j.jobId}`, 20, 95) / 100;
    // Seconds of CPU so far, as if this fraction had held since the job started
    // (now-anchored so successive polls advance with wall time).
    const runSec = durationSeconds(j.elapsed) + Math.floor((Date.now() - now) / 1000);
    const cpuSec = Math.round(runSec * cpus * cpuFrac);
    const hh = Math.floor(cpuSec / 3600);
    const mm = String(Math.floor((cpuSec % 3600) / 60)).padStart(2, "0");
    const ss = String(cpuSec % 60).padStart(2, "0");
    const allocMB = Number(tresMem(j.tres).replace(/G$/, "")) * 1024 || 16_384;
    const memK = Math.round(allocMB * 1024 * (demoUtil(`ram:${j.jobId}`, 15, 92) / 100));
    const gpus = demoJobGpus(j.tres);
    const gpuPart = gpus
      ? `,gres/gpumem=${demoUtil(`vram:${j.jobId}`, 8, 70) * 1024}M,gres/gpuutil=${demoUtil(`gpu:${j.jobId}`, 5, 99)}`
      : "";
    rows.push(`${j.jobId}.extern|energy=0`, `${j.jobId}.batch|cpu=${hh}:${mm}:${ss},energy=0${gpuPart},mem=${memK}K`);
  }
  return rows.join("\n") + "\n";
}

// ---------- dispatcher ----------

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function mockRunSsh(host: string, cmd: string): Promise<string> {
  const out = await dispatch(host, cmd);
  if (FIXTURE_LOG) mockCallLog.push({ host, cmd, out });
  return out;
}

async function dispatch(host: string, cmd: string): Promise<string> {
  // Slight delay so React shows loading states realistically in screenshots.
  await sleep(220);

  if (cmd === "whoami") return `${DEMO_USER}\n`;

  // GPU dashboard probe (gpu-dashboard.ts PROBE_CMD): two curls to the login
  // node's loopback, split on ---GPUJOBS---.
  if (cmd.startsWith("curl -sk ")) return buildDashboardResponse(host);

  // "My" jobs: squeue -h -u <user> -o ...; echo '---ALLOC---'; squeue -h -u <user> -O ...
  if (cmd.startsWith("squeue -h -u ")) {
    return buildMyResponse(jobsForHost(host), DEMO_USER);
  }

  // "All" jobs: squeue -h -o ...; echo '---ALLOC---'; squeue -h -O ...
  if (cmd.startsWith("squeue -h -o ")) {
    return buildAllResponse(jobsForHost(host));
  }

  // Running jobs on one node (the Node Utilization drill-down):
  //   squeue -h -w <node> -t RUNNING -o ...; echo '---ALLOC---'; squeue -h -w <node> -t RUNNING -O ...
  if (cmd.startsWith("squeue -h -w ")) {
    const m = /-w\s+(?:'([^']*)'|(\S+))/.exec(cmd);
    return buildNodeJobsResponse(jobsForHost(host), m ? (m[1] ?? m[2] ?? "") : "");
  }

  // Matches both halves of listNodes' `--future || plain` fallback command.
  if (cmd.startsWith("scontrol show node ") && cmd.includes("--oneliner")) {
    return buildNodesResponse(nodesForHost(host));
  }

  if (cmd.startsWith("scontrol show job ")) {
    const jobId = cmd
      .replace("scontrol show job ", "")
      .trim()
      .replace(/^'(.*)'$/, "$1");
    return jobDetail(host, jobId) + "\n";
  }

  // Queue snapshot (queue.ts): starts with sshare, then pending/running squeue + sprio.
  if (cmd.startsWith("sshare ")) return buildQueueResponse(host, cmd);

  // Per-job usage for your own running jobs (job-usage.ts).
  if (cmd.startsWith("sstat ")) return buildSstatResponse(host, cmd);

  if (cmd.startsWith("scancel ")) return "";

  return "";
}
