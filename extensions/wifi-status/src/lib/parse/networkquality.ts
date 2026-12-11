import type { BufferbloatGrade, SpeedResult } from "../types";
import { round1 } from "./ping";

interface NetworkQualityJson {
  base_rtt?: number;
  dl_throughput?: number;
  ul_throughput?: number;
  responsiveness?: number;
  dl_responsiveness?: number;
  ul_responsiveness?: number;
  interface_name?: string;
  end_date?: string;
}

/**
 * Parses `networkQuality -c`. Idle latency is `base_rtt`; latency under load is 60 000 / RPM, the same
 * figure macOS prints as "Responsiveness" (with -s, the worse of the download and upload values).
 */
export function parseNetworkQuality(json: string): Omit<SpeedResult, "at" | "networkKey" | "networkName"> {
  const data = JSON.parse(json) as NetworkQualityJson;
  const rpm = data.responsiveness ?? minDefined(data.dl_responsiveness, data.ul_responsiveness);
  const idleMs = typeof data.base_rtt === "number" ? round1(data.base_rtt) : null;
  const loadedMs = rpm ? round1(60000 / rpm) : null;
  return {
    provider: "networkquality",
    downloadMbps: typeof data.dl_throughput === "number" ? round1(data.dl_throughput / 1e6) : null,
    uploadMbps: typeof data.ul_throughput === "number" ? round1(data.ul_throughput / 1e6) : null,
    idleMs,
    loadedMs,
    rpm: rpm ? Math.round(rpm) : null,
    grade: idleMs !== null && loadedMs !== null ? bufferbloatGrade(loadedMs - idleMs) : null,
    rpmLabel: null,
    interfaceName: data.interface_name ?? null,
  };
}

function minDefined(a?: number, b?: number): number | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return Math.min(a, b);
}

/**
 * Grade from the extra delay under load: Waveform's bands (A+ < 5 ms, A < 30, B < 60, C < 200, D < 400, F ≥ 400)
 * applied to networkQuality's responsiveness delay (60000/RPM minus base RTT); not directly comparable with
 * Waveform's ping-based grade.
 */
export function bufferbloatGrade(extraMs: number): BufferbloatGrade {
  const extra = Math.max(0, extraMs);
  if (extra < 5) return "A+";
  if (extra < 30) return "A";
  if (extra < 60) return "B";
  if (extra < 200) return "C";
  if (extra < 400) return "D";
  return "F";
}

/** "Downlink capacity: 1.2 Gbps" / "523.468 Mbps" / "800 Kbps", in Mbps. */
function capacity(text: string, dir: "Downlink" | "Uplink"): number | null {
  const m = text.match(new RegExp(`^${dir} capacity: ([\\d.]+) (Gbps|Mbps|Kbps)`, "m"));
  if (!m) return null;
  const factor = m[2] === "Gbps" ? 1000 : m[2] === "Kbps" ? 0.001 : 1;
  return round1(Number(m[1]) * factor);
}

/**
 * Parses the summary networkQuality prints without -c:
 *   Uplink capacity: 91.678 Mbps / Downlink capacity: 523.468 Mbps
 *   Responsiveness: Medium (154.754 milliseconds | 387 RPM)
 *   Idle Latency: 37.971 milliseconds | 1580 RPM
 * The JSON of -c has the same numbers but not Apple's own label (Low / Medium / High), which Apple
 * publishes without RPM cut-offs, so the summary is the only source of it.
 */
export function parseNetworkQualitySummary(text: string): Omit<SpeedResult, "at" | "networkKey" | "networkName"> {
  const num = (re: RegExp) => {
    const m = text.match(re);
    return m ? Number(m[1]) : null;
  };
  const resp = text.match(/^Responsiveness: (\w+) \(([\d.]+) milliseconds \| (\d+) RPM\)/m);
  // Sequential runs (-s) print one line per direction: the worse one counts.
  const dirs = [
    ...text.matchAll(/^(?:Uplink|Downlink) Responsiveness: (\w+) \(([\d.]+) milliseconds \| (\d+) RPM\)/gm),
  ];
  // The worse of everything printed (a combined line and per-direction lines can both appear).
  const worst = [...(resp ? [resp] : []), ...dirs].sort((a, b) => Number(b[2]) - Number(a[2]))[0] ?? null;
  const idleMs = num(/^Idle Latency: ([\d.]+) milliseconds/m);
  const loadedMs = worst ? Number(worst[2]) : null;
  return {
    provider: "networkquality",
    downloadMbps: capacity(text, "Downlink"),
    uploadMbps: capacity(text, "Uplink"),
    idleMs: idleMs === null ? null : round1(idleMs),
    loadedMs: loadedMs === null ? null : round1(loadedMs),
    rpm: worst ? Number(worst[3]) : null,
    rpmLabel: worst ? worst[1] : null,
    grade: idleMs !== null && loadedMs !== null ? bufferbloatGrade(loadedMs - idleMs) : null,
    interfaceName: null,
  };
}
