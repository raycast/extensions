import { spawn } from "node:child_process";
import { BIN, exec as defaultExec, type Exec } from "./exec";
import { parseNetworkQualitySummary } from "./parse/networkquality";
import { round1 } from "./parse/ping";
import { parseNetstatBytes } from "./collect";
import type { SpeedResult } from "./types";

export type SpeedPhase = "latency" | "download" | "upload" | "under-load" | "done";

export interface SpeedProgress {
  phase: SpeedPhase;
  elapsedS: number;
  /** Live throughput from the interface's byte counters, in Mbps. */
  downMbps: number | null;
  upMbps: number | null;
  /** Median of the download phase's live samples, once that phase is over (the final figure comes at the end). */
  downSoFar?: number | null;
  /** Seconds since the current phase began. */
  phaseS?: number;
}

export type SpeedOutcome = Omit<SpeedResult, "at" | "networkKey" | "networkName">;

/**
 * When the test counts as moving data: clearly above what the Mac moved before it started (a busy Mac moves
 * a few Mbps on its own), but low enough for slow lines: 3 × the idle baseline, at least 1 and at most 10 Mbps.
 */
export function activeThreshold(baselineMbps: number): number {
  return Math.min(10, Math.max(1, baselineMbps * 3));
}

/**
 * Runs `networkQuality -s` (idle latency, then download, then upload, each with latency under load) and
 * reads its printed summary, the only output that carries Apple's own responsiveness label.
 * networkQuality only prints its result at the end, so the live numbers come from the interface's byte
 * counters (`netstat -ib`), read twice a second.
 */
export function runNetworkQuality(
  onProgress: (p: SpeedProgress) => void,
  options: { interfaceName?: string | null; exec?: Exec; signal?: AbortSignal } = {},
): Promise<SpeedOutcome> {
  const run = options.exec ?? defaultExec;
  const started = Date.now();
  let last: { rx: number; tx: number; t: number } | null = null;
  let phase: SpeedPhase = "latency";
  let phaseStart = started;
  let polling = true;
  let baseline: number | null = null;
  const downSamples: number[] = [];

  const poll = async () => {
    while (polling) {
      if (options.interfaceName) {
        const r = await run(BIN.netstat, ["-ib", "-I", options.interfaceName], { timeoutMs: 2000 });
        const b = parseNetstatBytes(r.stdout, options.interfaceName);
        const bytes = b ? { rx: b.inBytes, tx: b.outBytes } : null;
        const now = Date.now();
        if (bytes && last) {
          const dt = (now - last.t) / 1000;
          const down = round1(((bytes.rx - last.rx) * 8) / dt / 1e6);
          const up = round1(((bytes.tx - last.tx) * 8) / dt / 1e6);
          // The first interval is the idle baseline (networkQuality spends its first seconds on idle latency).
          if (baseline === null) baseline = Math.max(down, up);
          const next = nextPhase(phase, down, up, activeThreshold(baseline));
          if (next !== phase) phaseStart = now;
          phase = next;
          if (phase === "download") downSamples.push(down);
          if (polling)
            onProgress({
              phase,
              elapsedS: (now - started) / 1000,
              phaseS: (now - phaseStart) / 1000,
              downMbps: down,
              upMbps: up,
              downSoFar: phase === "upload" && downSamples.length ? median(downSamples) : null,
            });
        } else if (polling) {
          onProgress({ phase, elapsedS: (now - started) / 1000, downMbps: null, upMbps: null });
        }
        if (bytes) last = { ...bytes, t: now };
      } else {
        onProgress({ phase, elapsedS: (Date.now() - started) / 1000, downMbps: null, upMbps: null });
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  };

  // Stopped before it started (e.g. while the hotspot question was open): never start the test.
  if (options.signal?.aborted) return Promise.reject(new Error("Stopped"));
  return new Promise((resolve, reject) => {
    // -s: download first, then upload, each with its own latency under load (the grade takes the worse one).
    // Without -c it prints its summary, which carries Apple's own responsiveness label (Low/Medium/High).
    const child = spawn(BIN.networkQuality, ["-s"], { env: { ...process.env, LC_ALL: "C" } });
    const out: string[] = [];
    const err: string[] = [];
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d: string) => out.push(d));
    child.stderr.on("data", (d: string) => err.push(d));
    options.signal?.addEventListener("abort", () => child.kill());
    void poll();
    child.on("error", (e) => {
      polling = false;
      reject(e);
    });
    child.on("close", (code) => {
      polling = false;
      if (code !== 0) {
        reject(new Error(err.join("").trim() || `networkQuality exited with ${code}`));
        return;
      }
      try {
        const result = parseNetworkQualitySummary(out.join("").replace(/\r/g, "\n"));
        if (result.downloadMbps === null && result.uploadMbps === null)
          throw new Error("networkQuality printed no result");
        resolve(result);
      } catch (e) {
        reject(e);
      }
    });
  });
}

/**
 * networkQuality -s runs idle latency, then download, then upload; latency under load is measured during
 * both. The phase follows the byte counters: download while received data flows, upload once sent data flows
 * (and outweighs what is received). It never goes back.
 */
export function nextPhase(current: SpeedPhase, downMbps: number, upMbps: number, threshold = 10): SpeedPhase {
  if (current === "latency" && downMbps >= threshold) return "download";
  if ((current === "latency" || current === "download") && upMbps >= threshold && upMbps > downMbps) return "upload";
  return current;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** "33 % slower than usual" against the median download of the last results on this network. */
export function compareWithHistory(result: SpeedResult, history: SpeedResult[]): string | null {
  const previous = history
    .filter((h) => h.at !== result.at && h.networkKey === result.networkKey && h.downloadMbps !== null)
    .slice(-5);
  if (previous.length === 0 || result.downloadMbps === null) return null;
  const usual = median(previous.map((h) => h.downloadMbps!));
  if (usual <= 0) return null;
  const diff = Math.round(((result.downloadMbps - usual) / usual) * 100);
  const n = previous.length;
  const basis = `the last ${n === 1 ? "result" : `${n} results`} on this network (median ${Math.round(usual)} Mbps)`;
  if (Math.abs(diff) < 10) return `About as fast as ${basis}.`;
  return diff < 0 ? `${-diff} % slower than ${basis}.` : `${diff} % faster than ${basis}.`;
}

export const GRADE_LINE: Record<string, string> = {
  "A+": "Video calls will stay smooth, even while something downloads.",
  A: "Video calls will stay smooth, even while something downloads.",
  B: "Video calls will stay smooth; big downloads add a little delay.",
  C: "Video calls may stutter a little while something big downloads.",
  D: "Video calls will stutter while something downloads.",
  F: "Video calls will stutter badly while something downloads.",
};
