import { Color } from "@raycast/api";

export const STATE_COLORS: Record<string, Color> = {
  RUNNING: Color.Green,
  PENDING: Color.Yellow,
  COMPLETING: Color.Purple,
  COMPLETED: Color.Blue,
  CANCELLED: Color.SecondaryText,
  FAILED: Color.Red,
  TIMEOUT: Color.Red,
  PREEMPTED: Color.Orange,
  SUSPENDED: Color.Orange,
  CONFIGURING: Color.Yellow,
};

export function stateColor(state: string): Color {
  return STATE_COLORS[state] ?? Color.SecondaryText;
}

// Parse a Slurm ISO datetime ("2025-06-10T14:23:45") into a Date. Returns null
// for empty / sentinel values ("Unknown", "N/A", "None") or anything unparseable.
export function parseSlurmDateTime(s: string): Date | null {
  const v = (s ?? "").trim();
  if (!v || v === "Unknown" || v === "N/A" || v === "None") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const [, y, mo, d, hh, mm, ss] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), Number(ss));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatSlurmDuration(s: string): string {
  const v = (s ?? "").trim();
  if (!v) return "—";
  if (v.toUpperCase() === "UNLIMITED") return "unlimited";
  const total = parseSlurmDurationSeconds(v);
  if (total == null) return v;
  return formatDurationSeconds(total);
}

// Human-readable duration from a raw second count, e.g. 8045 → "2h 14m".
// Seconds are only shown for sub-hour durations, matching formatSlurmDuration.
export function formatDurationSeconds(total: number): string {
  if (!Number.isFinite(total) || total <= 0) return "0s";
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = Math.floor(total % 60);
  const parts: string[] = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (seconds && total < 3600) parts.push(`${seconds}s`);
  return parts.join(" ") || "0s";
}

export function parseSlurmDurationSeconds(v: string): number | null {
  const dashSplit = v.split("-");
  let days = 0;
  let rest = v;
  if (dashSplit.length === 2) {
    const d = Number(dashSplit[0]);
    if (!Number.isFinite(d)) return null;
    days = d;
    rest = dashSplit[1];
  }
  const parts = rest.split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  let h = 0;
  let m = 0;
  let s = 0;
  if (dashSplit.length === 2) {
    if (parts.length === 3) [h, m, s] = parts;
    else if (parts.length === 2) [h, m] = parts;
    else return null;
  } else if (parts.length === 3) {
    [h, m, s] = parts;
  } else if (parts.length === 2) {
    [m, s] = parts;
  } else {
    return null;
  }
  return days * 86_400 + h * 3600 + m * 60 + s;
}

// Unicode meter for metadata label values, e.g. "████░░░░░░░░". `fraction` is
// clamped to [0,1]; `width` is the segment count.
export function progressBar(fraction: number, width = 12): string {
  const f = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  const filled = Math.round(f * width);
  return "█".repeat(filled) + "░".repeat(width - filled);
}

export function formatBytesMB(mb: number): string {
  if (!Number.isFinite(mb) || mb <= 0) return "0 MB";
  if (mb >= 1024 * 1024) return `${(mb / (1024 * 1024)).toFixed(1)} TB`;
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.round(mb)} MB`;
}

export function formatPercent(num: number, den: number): string {
  if (!den) return "—";
  return `${Math.round((num / den) * 100)}%`;
}

// Raycast lays out a List.Item as: icon + title + subtitle on the left, and
// accessories on the right. The subtitle (we use it for the job name) is the
// element Raycast lets overflow — the title and accessories keep their space,
// so a long job name shoves accessories (e.g. the GPU tag) off the right edge.
// Raycast exposes no row width or resize hook, so we can't measure pixels; we
// instead give the name whatever character budget the row has left after the
// title + accessories (which are right-bounded) take their share. Names that
// fit keep their full text; only names that would actually overflow get an
// ellipsis — so the name grows and shrinks with the rest of the row. ROW_CHAR_-
// BUDGET approximates the default Raycast window's content width: raise it if
// names look over-truncated, lower it if accessories still get clipped.
//
// ACCESSORY_PADDING reserves slack around every right-bounded chip so the name
// (and only the name) absorbs any shortfall — in particular the variable-width
// "elapsed / timeLimit" chip must never be the element that gets ellipsized.
const ROW_CHAR_BUDGET = 112;
const ACCESSORY_PADDING = 6; // per-element gap/slack Raycast adds around each chip

export function fitSubtitleToRow(name: string, rowTexts: string[]): string {
  const used = rowTexts.reduce((n, t) => n + t.length + ACCESSORY_PADDING, 0);
  const max = Math.max(6, ROW_CHAR_BUDGET - used);
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

export function shortReason(reason: string | undefined): string {
  if (!reason || reason === "None") return "";
  return reason;
}

export function gpuCountFromGres(gres: string): number {
  // gres examples: "gpu:a100:4(S:0-1)", "gpu:8", "gpu:rtx2080ti:2", "(null)"
  if (!gres || gres === "(null)") return 0;
  const m = /(?:^|,)gpu(?::[^:,(]+)?:(\d+)/.exec(gres);
  return m ? Number(m[1]) : 0;
}

export function gpuCountFromTres(tres: string): number {
  // AllocTRES/CfgTRES examples: "cpu=16,mem=128G,gres/gpu=2", "cpu=64,gres/gpu:a100=4"
  if (!tres || tres === "(null)") return 0;
  const eqM = /gres\/gpu(?::[^=,]+)?=(\d+)/.exec(tres);
  if (eqM) return Number(eqM[1]);
  // Per-node gres form (squeue %b): "gres/gpu:A100:4", "gres/gpu:2g.10gb:1", "gres/gpu:1".
  const colonM = /gres\/gpu:(?:[^:=,]+:)?(\d+)(?:$|,)/.exec(tres);
  return colonM ? Number(colonM[1]) : 0;
}

export function memFromTres(tres: string): string | null {
  if (!tres || tres === "N/A" || tres === "(null)") return null;
  const m = /(?:^|,)mem=(\d+)([TGMK]?)/i.exec(tres);
  if (!m) return null;
  const val = Number(m[1]);
  const unit = (m[2] ?? "").toUpperCase();
  if (unit === "M" || unit === "") {
    const gb = val / 1024;
    return gb >= 1 ? `${Number.isInteger(gb) ? gb : gb.toFixed(1)}G` : `${val}M`;
  }
  return `${val}${unit || "M"}`;
}

export function gpuLabelFromTres(tres: string): string | null {
  if (!tres || tres === "N/A" || tres === "(null)") return null;
  // Prefer typed TRES form: "gres/gpu:a100=2", "gres/gpu:rtx_pro_6000=1".
  // AllocTRES typically contains BOTH "gres/gpu=N" and "gres/gpu:<model>=N",
  // so we scan for the typed form first to surface the model name.
  const typedM = /gres\/gpu:([^=,]+)=(\d+)/.exec(tres);
  if (typedM) {
    const count = Number(typedM[2]);
    if (!count) return null;
    return `${count}×${prettifyGpuModel(typedM[1])}`;
  }
  // Generic TRES form: "gres/gpu=2".
  const genericM = /gres\/gpu=(\d+)/.exec(tres);
  if (genericM) {
    const count = Number(genericM[1]);
    if (!count) return null;
    return `${count} GPU`;
  }
  // Per-node gres form (squeue %b / tres-per-node): "gres/gpu:A100:4",
  // "gres/gpu:2g.10gb:1" (MIG), "gres/gpu:1" (untyped). Distinct from the typed
  // AllocTRES form above in that the count follows a colon, not "=". This is the
  // shape seen on pending jobs whose AllocTRES isn't populated yet.
  const perNodeM = /gres\/gpu:(?:([^:=,]+):)?(\d+)(?:$|,)/.exec(tres);
  if (perNodeM) {
    const count = Number(perNodeM[2]);
    if (!count) return null;
    return perNodeM[1] ? `${count}×${prettifyGpuModel(perNodeM[1])}` : `${count} GPU`;
  }
  // GRES format (legacy / squeue %b): "gpu:a100:2", "gpu:8".
  const gresM = /(?:^|,)gpu(?::([^:,(]+))?:(\d+)/.exec(tres);
  if (gresM) {
    const count = Number(gresM[2]);
    if (!count) return null;
    return gresM[1] ? `${count}×${prettifyGpuModel(gresM[1])}` : `${count} GPU`;
  }
  return null;
}

// Count + raw gres type token for a job's allocated GPUs, e.g.
// "cpu=64,gres/gpu:rtx_pro_6000=4" → { count: 4, type: "rtx_pro_6000" }.
// `type` is the lowercase Slurm token (feed it to prettifyGpuModel for display
// and gpuVramGb for VRAM); it is null for the generic "gres/gpu=N" form.
export function gpuInfoFromTres(tres: string): { count: number; type: string | null } | null {
  if (!tres || tres === "N/A" || tres === "(null)") return null;
  const typedM = /gres\/gpu:([^=,]+)=(\d+)/.exec(tres);
  if (typedM) {
    const count = Number(typedM[2]);
    return count ? { count, type: typedM[1] } : null;
  }
  const genericM = /gres\/gpu=(\d+)/.exec(tres);
  if (genericM) {
    const count = Number(genericM[1]);
    return count ? { count, type: null } : null;
  }
  // Per-node gres form (squeue %b): "gres/gpu:A100:4", "gres/gpu:2g.10gb:1", "gres/gpu:1".
  const perNodeM = /gres\/gpu:(?:([^:=,]+):)?(\d+)(?:$|,)/.exec(tres);
  if (perNodeM) {
    const count = Number(perNodeM[2]);
    return count ? { count, type: perNodeM[1] ?? null } : null;
  }
  const gresM = /(?:^|,)gpu(?::([^:,(]+))?:(\d+)/.exec(tres);
  if (gresM) {
    const count = Number(gresM[2]);
    return count ? { count, type: gresM[1] ?? null } : null;
  }
  return null;
}

export function prettifyGpuModel(raw: string): string {
  // Slurm gres types are lowercase with underscores (e.g. "rtx_pro_6000",
  // "a100", "h200"). Replace underscores with spaces and uppercase the first
  // character of each token for readability.
  return raw
    .split("_")
    .map((t) => (t.length ? t[0].toUpperCase() + t.slice(1) : t))
    .join(" ");
}

// ---------- node display ----------

// scontrol returns "MIXED+DRAIN" etc. Take the leading flag. No longer used by
// nodeAccessories (row-ui.ts) — which now prints the full compound state on the rows that get a
// state chip at all — but retained as part of the macOS port's golden-fixture
// parity contract (scripts/export-fixtures.ts in the slurmbar repo).
export function shortNodeState(state: string): string {
  return state.split("+")[0].split(",")[0];
}

export function nodeStateColor(state: string): Color {
  const s = state.toLowerCase();
  if (s.includes("down") || s.includes("drain") || s.includes("fail")) return Color.Red;
  if (s.includes("alloc")) return Color.Blue;
  if (s.includes("mix")) return Color.Purple;
  if (s.includes("idle")) return Color.Green;
  if (s.includes("reserved") || s.includes("maint")) return Color.Orange;
  return Color.SecondaryText;
}

export type NodeTag = { value: string; color: Color };

// Node-state flags that say nothing the coloured circle beside the row doesn't
// already say. Green/blue/purple map 1:1 onto idle/allocated/mixed, so spelling
// those out spends row width on a duplicate signal. Everything *else* gets a
// chip, because the colour is lossy exactly where it matters: red covers DOWN
// and DRAINED and FAIL — "the node is dead" versus "an admin is draining it,
// my jobs are still running" — and orange merges RESERVED with MAINT.
// PLANNED is the backfill scheduler's marker on an otherwise-healthy node, so
// it stays benign and a `mixed+planned` node reads clean.
const BENIGN_NODE_STATES = /^(idle|alloc\w*|mix\w*|planned|completing)$/i;

export function notableNodeState(state: string): boolean {
  return state.split(/[+,]/).some((flag) => flag.trim() && !BENIGN_NODE_STATES.test(flag.trim()));
}

// Slurm durations to h:mm, dropping the seconds that no scheduling decision
// turns on. Accepts every shape squeue emits — `MM:SS`, `HH:MM:SS`,
// `D-HH:MM:SS` — and returns anything it doesn't recognise (`UNLIMITED`,
// `INVALID`, `N/A`) untouched. Sub-hour values become `0:MM` rather than losing
// their unit: stripping the seconds off `45:23` would otherwise print a bare
// `45` that reads as 45 hours.
export function shortDuration(raw: string): string {
  const s = raw.trim();
  const m = /^(?:(\d+)-)?(\d+):(\d+)(?::(\d+))?$/.exec(s);
  if (!m) return s;
  const [, days, first, second, third] = m;
  const hasSeconds = third != null;
  const hours = hasSeconds ? first : "0";
  const mins = hasSeconds ? second : first;
  return `${days ? `${days}-${hours.padStart(2, "0")}` : hours}:${mins.padStart(2, "0")}`;
}

export function gpuModelFromGres(gres: string, features: string): string {
  if (!gres || gres === "(null)") return "";
  const m = /(?:^|,)gpu:([^:,(]+):\d+/.exec(gres);
  if (m) return m[1];
  // fall back to features for the model name
  const featTokens = features.split(",").map((t) => t.trim().toLowerCase());
  const guesses = ["a100", "h100", "v100", "a40", "rtx3090", "rtx2080ti"];
  for (const g of guesses) {
    if (featTokens.includes(g)) return g;
  }
  return "gpu";
}

// ---------- display conventions ----------
//
// One representation per kind of value, used by every view. The older helpers
// above (formatSlurmDuration, formatDurationSeconds, formatBytesMB, shortDuration,
// gpuLabelFromTres, …) keep their exact outputs because the macOS port's golden
// fixtures pin them; new UI code should reach for these instead.
//
//   duration   formatDuration(8045)           → "2h 14m"   (two largest units, no seconds past 1 min)
//              formatSlurmClock("7-00:00:00") → "7d"       ("UNLIMITED" → "∞", junk → "—")
//   job clock  jobClock("2:14:35", "18:00:00", "RUNNING") → "2h 14m / 18h"; pending → "limit 6h"
//   moments    formatWhen(date)               → "in 15h 46m · Tomorrow 08:13" / "2h ago · Today 14:25"
//   memory     formatMem(262144)              → "256 GB"   (MB in, trailing ".0" dropped)
//   VRAM       formatVram(1229, 96000)        → "1.2/94 GB"
//   GPUs       formatGpuAlloc(tres)           → "4× H100" / "1 GPU" / "2 GPUs"
//   percent    formatPct(87.4)                → "87%"

// Compact duration: the two most significant units, so a value never takes more
// than one glance — "3d 8h", "2h 14m", "45m", "12s". Seconds only appear below a
// minute; nothing about a batch job turns on them.
export function formatDuration(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec < 0) return "—";
  const sec = Math.floor(totalSec);
  const d = Math.floor(sec / 86_400);
  const h = Math.floor((sec % 86_400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d) return h ? `${d}d ${h}h` : `${d}d`;
  if (h) return m ? `${h}h ${m}m` : `${h}h`;
  if (m) return `${m}m`;
  return `${sec}s`;
}

// A raw Slurm duration (`MM:SS`, `HH:MM:SS`, `D-HH:MM:SS`) in the compact form.
// `UNLIMITED` reads as "∞"; anything unparseable (`INVALID`, `N/A`, "") as "—".
export function formatSlurmClock(raw: string | undefined): string {
  const v = (raw ?? "").trim();
  if (v.toUpperCase() === "UNLIMITED") return "∞";
  const sec = v ? parseSlurmDurationSeconds(v) : null;
  return sec == null ? "—" : formatDuration(sec);
}

// The "how far along is it" chip shared by every job row: elapsed against the
// limit. A pending job has no elapsed time worth printing, so it shows the limit
// it asked for instead.
export function jobClock(elapsed: string, timeLimit: string, state: string): string {
  if (state.toUpperCase().startsWith("PENDING")) return `limit ${formatSlurmClock(timeLimit)}`;
  return `${formatSlurmClock(elapsed)} / ${formatSlurmClock(timeLimit)}`;
}

// "in 15h 46m" / "2h 14m ago" / "just now", with the same unit rules as
// formatDuration so a relative time and a duration never disagree in style.
export function formatRelative(date: Date, nowMs = Date.now()): string {
  const diff = Math.round((date.getTime() - nowMs) / 1000);
  if (Math.abs(diff) < 60) return "just now";
  const phrase = formatDuration(Math.abs(diff));
  return diff > 0 ? `in ${phrase}` : `${phrase} ago`;
}

// Absolute wall-clock time, 24 h, anchored to the nearest day name a person
// would use: "Today 14:25", "Tomorrow 08:13", "Yesterday 23:02", "Thu Dec 11
// 08:13", and only outside the current year "Dec 11 2025 08:13".
export function formatAbsolute(date: Date, nowMs = Date.now()): string {
  const time = date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });
  const now = new Date(nowMs);
  const dayDiff = Math.round((startOfDay(date) - startOfDay(now)) / 86_400_000);
  if (dayDiff === 0) return `Today ${time}`;
  if (dayDiff === 1) return `Tomorrow ${time}`;
  if (dayDiff === -1) return `Yesterday ${time}`;
  const dayMonth = date.toLocaleDateString("en-US", { day: "numeric", month: "short" });
  if (date.getFullYear() !== now.getFullYear()) return `${dayMonth} ${date.getFullYear()} ${time}`;
  const weekday = date.toLocaleDateString("en-US", { weekday: "short" });
  return `${weekday} ${dayMonth} ${time}`;
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

// The one way a moment is shown: relative first (what you usually want), then
// the absolute time to pin it down. "in 15h 46m · Tomorrow 08:13".
export function formatWhen(date: Date | null, nowMs = Date.now()): string {
  if (!date) return "—";
  return `${formatRelative(date, nowMs)} · ${formatAbsolute(date, nowMs)}`;
}

// formatWhen for a raw Slurm timestamp ("2026-12-10T08:13:22"); "—" for the
// sentinels scontrol prints when a time isn't known yet.
export function formatSlurmWhen(raw: string | undefined, nowMs = Date.now()): string {
  return formatWhen(parseSlurmDateTime(raw ?? ""), nowMs);
}

// Memory from a megabyte count: "512 MB", "1.5 GB", "256 GB", "2 TB". Slurm's
// "M"/"G" are binary units, so 1024 steps — but labelled the way Slurm and every
// scheduler doc label them.
export function formatMem(mb: number): string {
  if (!Number.isFinite(mb) || mb <= 0) return "—";
  if (mb >= 1024 * 1024) return `${trimFixed(mb / (1024 * 1024))} TB`;
  if (mb >= 1024) return `${trimFixed(mb / 1024)} GB`;
  return `${Math.round(mb)} MB`;
}

// One decimal below 10, whole numbers above; never a trailing ".0".
function trimFixed(v: number): string {
  return v >= 10 ? String(Math.round(v)) : String(Number(v.toFixed(1)));
}

// The `mem=` term of a TRES string in megabytes ("mem=256G" → 262144).
export function memMBFromTres(tres: string | undefined): number | null {
  if (!tres || tres === "N/A" || tres === "(null)") return null;
  const m = /(?:^|,)mem=(\d+(?:\.\d+)?)([TGMK]?)/i.exec(tres);
  if (!m) return null;
  const val = Number(m[1]);
  const scale: Record<string, number> = { T: 1024 * 1024, G: 1024, M: 1, K: 1 / 1024, "": 1 };
  return val * (scale[(m[2] ?? "").toUpperCase()] ?? 1);
}

export function formatMemTres(tres: string | undefined): string | null {
  const mb = memMBFromTres(tres);
  return mb ? formatMem(mb) : null;
}

// GPU memory in use against capacity, both in MiB: "1.2/94 GB". Compact on
// purpose — it sits in list rows next to other chips.
export function formatVram(usedMiB: number | null | undefined, totalMiB: number | null | undefined): string {
  if (usedMiB == null || !totalMiB) return "—";
  return `${trimFixed(usedMiB / 1024)}/${trimFixed(totalMiB / 1024)} GB`;
}

// A job's GPU allocation: "4× H100", "1× Rtx Pro 6000", or untyped "1 GPU" /
// "2 GPUs". null when the job holds none.
export function formatGpuAlloc(tres: string | undefined): string | null {
  const info = gpuInfoFromTres(tres ?? "");
  if (!info) return null;
  if (info.type) return `${info.count}× ${prettifyGpuModel(info.type)}`;
  return `${info.count} ${info.count === 1 ? "GPU" : "GPUs"}`;
}

// A node shape's GPUs, from the gres model token (gpuModelFromGres): "8× A100".
export function formatGpuShape(count: number, model: string): string {
  return !model || model === "gpu"
    ? `${count} ${count === 1 ? "GPU" : "GPUs"}`
    : `${count}× ${prettifyGpuModel(model)}`;
}

export function formatPct(v: number | null | undefined): string {
  return v == null || !Number.isFinite(v) ? "—" : `${Math.round(v)}%`;
}

// Saturation tint shared by every live-utilization figure: green = headroom,
// orange = busy, red = near saturation, grey = no reading.
export function utilColor(pct: number | null | undefined): Color {
  if (pct == null || !Number.isFinite(pct)) return Color.SecondaryText;
  if (pct >= 90) return Color.Red;
  if (pct >= 70) return Color.Orange;
  return Color.Green;
}

// squeue's pending reason arrives parenthesised in the %R column ("(Priority)")
// and scontrol's as a bare word, "None" when there is none. Normalise both.
export function cleanReason(raw: string | undefined): string {
  const v = (raw ?? "").trim().replace(/^\((.*)\)$/, "$1");
  return v === "None" || v === "(null)" ? "" : v;
}

// Plain-language gloss for the pending reasons people actually hit. Unknown
// reasons get no gloss; the raw code is always shown next to it anyway.
const PENDING_REASONS: Record<string, string> = {
  Priority: "Higher-priority jobs are queued ahead of it",
  Resources: "Waiting for enough nodes / GPUs to free up",
  Dependency: "Waiting for a job it depends on",
  DependencyNeverSatisfied: "A dependency failed — this job will never start",
  BeginTime: "Held until its requested start time",
  JobHeldUser: "Held by you (scontrol release to start it)",
  JobHeldAdmin: "Held by an administrator",
  ReqNodeNotAvail: "A requested node is unavailable (down, drained or reserved)",
  Reservation: "Waiting for its reservation to start",
  PartitionTimeLimit: "Time limit exceeds the partition's maximum",
  QOSMaxGRESPerUser: "You are at your QOS limit for GPUs",
  QOSMaxCpuPerUserLimit: "You are at your QOS limit for CPUs",
  QOSMaxJobsPerUserLimit: "You are at your QOS limit for running jobs",
  AssocGrpGRES: "Your account is at its GPU limit",
  AssocMaxJobsLimit: "Your account is at its running-job limit",
};

export function explainPendingReason(reason: string): string | null {
  return PENDING_REASONS[reason] ?? null;
}

export type JobTiming = {
  elapsedSec: number | null;
  limitSec: number | null; // null = UNLIMITED / unknown
  remainingSec: number | null; // running + limited only
  progress: number | null; // 0..1, limited + elapsed known
  submit: Date | null;
  start: Date | null; // actual start, or the scheduler's estimate while pending
  end: Date | null; // actual end, or the time-limit deadline while running
};

// The time facts the job detail renders, from `scontrol show job` fields. Pure
// (takes `nowMs`) so a 1 Hz re-render keeps elapsed / remaining ticking.
export function jobTiming(fields: Record<string, string>, nowMs: number): JobTiming {
  const state = (fields.JobState ?? "").toUpperCase();
  const running = state.startsWith("RUNNING");
  const pending = state.startsWith("PENDING");
  const start = parseSlurmDateTime(fields.StartTime ?? "");
  const end = parseSlurmDateTime(fields.EndTime ?? "");
  const rawLimit = (fields.TimeLimit ?? "").trim();
  const limitSec = rawLimit.toUpperCase() === "UNLIMITED" || !rawLimit ? null : parseSlurmDurationSeconds(rawLimit);

  let elapsedSec: number | null = null;
  if (!pending && start) {
    if (running) elapsedSec = Math.max(0, Math.round((nowMs - start.getTime()) / 1000));
    else if (end) elapsedSec = Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000));
  }
  if (elapsedSec == null && !pending && fields.RunTime) elapsedSec = parseSlurmDurationSeconds(fields.RunTime);

  const remainingSec = running && limitSec != null && elapsedSec != null ? Math.max(0, limitSec - elapsedSec) : null;
  const progress =
    limitSec != null && limitSec > 0 && elapsedSec != null ? Math.max(0, Math.min(1, elapsedSec / limitSec)) : null;

  return {
    elapsedSec,
    limitSec,
    remainingSec,
    progress,
    submit: parseSlurmDateTime(fields.SubmitTime ?? ""),
    start,
    end: end ?? (running && start && limitSec != null ? new Date(start.getTime() + limitSec * 1000) : null),
  };
}
