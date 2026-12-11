import { compareWithHistory, GRADE_LINE, type SpeedPhase, type SpeedProgress } from "./speedtest";
import { downloadWords, rateDownload, rateGrade, rateUpload, uploadWords, worst } from "./thresholds";
import { activities, type Activity, type ActivityInput } from "./activities";
import {
  header,
  label,
  listRows,
  listRowsHeight,
  problem,
  sans,
  segBar,
  svgDoc,
  valueUnit,
  type Fact,
  type ListRowSpec,
  type NodeKind,
  iconLabel,
  gauge,
  gaugeShare,
} from "./visual";
import { factsImages, lowerFirst, type ChartWriter, mbps } from "./model";
import type { SpeedResult, Tone } from "./types";
import type { Metered } from "./diagnose";
import { SQM_STEPS } from "./copy";

/** A delay rounded to whole milliseconds, as on the speed card; no unit after a dash. */
export const wholeMs = (v: number | null) => (v === null ? "–" : `${Math.round(v)} ms`);

/** networkQuality -s: the delay with the line idle, then download, then upload (each measures the delay under load). */
const STEPS: { ids: SpeedPhase[]; label: string }[] = [
  { ids: ["latency"], label: "idle delay" },
  { ids: ["download"], label: "download" },
  { ids: ["upload", "under-load"], label: "upload" },
];

/** The phases in plain words: "idle delay done, download running, upload waiting". */
/** The question before a manual speed test on a metered or unknown connection; null when it may just run. */
export function meteredPrompt(m: Metered): { title: string; message: string } | null {
  if (m === "unmetered") return null;
  return m === "metered"
    ? {
        title: "Run a speed test on a metered connection?",
        message: "You are on a phone hotspot or in Low Data Mode. A speed test can move about 1 to 2 GB of data.",
      }
    : {
        title: "Run a speed test on this connection?",
        message:
          "Couldn't tell whether this connection is metered (phone hotspot or Low Data Mode). A test can use about 1 to 2 GB.",
      };
}

/**
 * The speed result to show for the current network: a test just finished on it, else its own last test. A test
 * finished on another network (you switched since) never stands in for this one.
 */
export function currentSpeedResult(
  done: SpeedResult | null,
  last: SpeedResult | null,
  key: string | null,
): SpeedResult | null {
  return done && done.networkKey === key ? done : last;
}

export function phaseLine(phase: SpeedPhase): string {
  const at = phase === "done" ? STEPS.length : STEPS.findIndex((s) => s.ids.includes(phase));
  return STEPS.map((s, i) => `${s.label} ${i < at ? "done" : i === at ? "running" : "waiting"}`).join(", ");
}

export function runningMarkdown(p: SpeedProgress, chart?: ChartWriter): string {
  const words = `Speed test running: ${phaseLine(p.phase)}, ${Math.round(p.elapsedS)} s. Download ${mbps(p.downMbps)}, upload ${mbps(p.upMbps)}.`;
  return chart ? `![${words}](${chart("speed", speedCardSvg({ kind: "running", progress: p }))})` : words;
}

/** Copy Result: the same Mbps format as every screen, and never a unit after a dash. */
export function copyResultText(r: SpeedResult): string {
  const rpm = r.rpm === null ? "" : ` (${Math.round(r.rpm)} RPM)`;
  return `Download ${mbps(r.downloadMbps)}, upload ${mbps(r.uploadMbps)}, idle ${wholeMs(r.idleMs)}, under load ${wholeMs(r.loadedMs)}, responsiveness ${r.rpmLabel ?? "–"}${rpm}, bufferbloat grade ${r.grade ?? "–"}`;
}

/** A+ and A: green, nothing to do. */
export const isGoodGrade = (g: string | null | undefined) => g === "A+" || g === "A";

/**
 * One plain sentence for the whole result: the download and upload in plain words, plus
 * what the bufferbloat grade means for calls from grade C.
 */
export function speedSentence(result: SpeedResult): string {
  if (result.downloadMbps === null && result.uploadMbps === null)
    return "The test didn't finish: no speed was measured.";
  if (result.downloadMbps === null) return "The download speed wasn't measured.";
  const words =
    result.uploadMbps === null
      ? `${downloadWords(result.downloadMbps)}; the upload wasn't measured.`
      : `${downloadWords(result.downloadMbps)}; ${lowerFirst(uploadWords(result.uploadMbps))}.`;
  const g = result.grade;
  // From grade C calls stutter under load: never "good for video calls" first and "stutter" after it.
  if ((g === "C" || g === "D" || g === "F") && rateUpload(result.uploadMbps) === "green") {
    const d = result.downloadMbps;
    const speed = d >= 100 ? "Plenty of speed" : d >= 25 ? "Fast enough for 4K" : downloadWords(d);
    return `${speed}, but ${lowerFirst(GRADE_LINE[g])}`;
  }
  return g === "C" || g === "D" || g === "F" ? `${words} ${GRADE_LINE[g]}` : words;
}

/** The activities from a speed result, with the live ping and loss when the main view has them. */
export function speedActivities(
  result: SpeedResult | null,
  live: Pick<ActivityInput, "pingMs" | "jitterMs" | "lossPct" | "lost"> | null = null,
): Activity[] {
  return activities({
    pingMs: live?.pingMs ?? result?.idleMs ?? null,
    jitterMs: live?.jitterMs ?? null,
    lossPct: live?.lossPct ?? null,
    lost: live?.lost,
    grade: result?.grade ?? null,
    downMbps: result?.downloadMbps ?? null,
    upMbps: result?.uploadMbps ?? null,
  });
}

export { SQM_STEPS };

/**
 * What the card doesn't draw as a big value, as a facts block (no metadata table): the delay idle and under
 * load, the port, the tool and the provider.
 */
function speedFacts(result: SpeedResult, provider?: string | null): Fact[] {
  const bad = problem(rateGrade(result.grade));
  return [
    { label: "Delay, idle", value: wholeMs(result.idleMs) },
    { label: "Delay, under load", value: wholeMs(result.loadedMs), focus: bad && result.loadedMs !== null },
    ...(result.interfaceName ? [{ label: "Network port", value: result.interfaceName }] : []),
    ...(provider ? [{ label: "Provider", value: provider }] : []),
    { label: "Measured with", value: "macOS networkQuality" },
  ];
}

/** The finished test as one card; the alt text says everything in words. Steps only from grade C. */
export function resultMarkdown(
  result: SpeedResult,
  history: SpeedResult[],
  chart?: ChartWriter,
  acts: Activity[] = speedActivities(result),
  when?: string,
  provider?: string | null,
): string {
  const comparison = compareWithHistory(result, history);
  const steps = result.grade && !isGoodGrade(result.grade) && result.grade !== "B" ? SQM_STEPS : [];
  const words = [
    speedSentence(result),
    `Download ${mbps(result.downloadMbps)}, upload ${mbps(result.uploadMbps)}, bufferbloat grade ${result.grade ?? "not measured"}${result.rpm ? `, responsiveness ${result.rpmLabel ? `${result.rpmLabel}, ` : ""}${result.rpm} RPM` : ""}.`,
    ...(comparison ? [comparison] : []),
    ...acts.map((u) => `${u.label}: ${u.text}.`),
    ...steps.map((st, i) => `${i + 1}. ${st}`),
  ].join(" ");
  if (!chart) return words;
  const spec: SpeedCardSpec = { kind: "done", result, comparison, steps: [], acts, when };
  return [
    `![${words}](${chart("speed", speedCardSvg(spec))})`,
    `![${acts.map((u) => `${u.label}: ${u.text}`).join(", ")}](${chart("speed-rows", speedRowsSvg(spec))})`,
    ...factsImages("speed-facts", "Measurement", speedFacts(result, provider), chart),
    ...(steps.length ? ["**What to do**", steps.map((st, i) => `${i + 1}. ${st}`).join("\n")] : []),
  ].join("\n\n");
}

function fmt(v: number | null): string {
  if (v === null) return "–";
  return v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
}

/** "Copy Check for AI" for a speed test: what we measured, the command, one question. */
export function speedAiCheck(result: SpeedResult): string {
  return [
    "I'm checking my internet connection on a Mac (macOS). Here is what I measured:",
    `- Speed test (macOS networkQuality): download ${mbps(result.downloadMbps)}, upload ${mbps(result.uploadMbps)}`,
    `- Delay with the line idle ${wholeMs(result.idleMs)}, while downloading and uploading ${wholeMs(result.loadedMs)}${result.rpm ? ` (responsiveness ${result.rpmLabel ? `${result.rpmLabel}, ` : ""}${result.rpm} RPM)` : ""}: bufferbloat grade ${result.grade ?? "–"}`,
    "Command I used (I can run it in Terminal and paste the output):",
    "  networkQuality -v",
    "Question: What should I change on my router so calls stay smooth while something downloads?",
  ].join("\n");
}

// ---- The speed card ----------------------------------------------------------------------------------------

type Column = {
  icon?: NodeKind;
  label: string;
  value: string;
  unit?: string;
  tone?: Tone;
  status?: string;
  progress?: number;
  focus?: boolean;
};

export type SpeedCardSpec =
  | {
      kind: "done";
      result: SpeedResult;
      comparison: string | null;
      steps: readonly string[];
      acts?: Activity[];
      /** When it was measured ("12 min ago"), on the card's chip; "Done" without it. */
      when?: string;
    }
  | { kind: "running"; progress: SpeedProgress };

const RESP_LEVELS = ["Low", "Medium", "High"] as const;

/** The list's detail pane is narrow: the speed card and its rows are drawn at the pane width. */
const SPEED_CARD_W = 460;

/**
 * One card: a header (the sentence, the comparison), Download / Upload / Bufferbloat as large values with
 * mono labels (while running, a status word and a thin bar under each), responsiveness as three segments
 * (Low, Medium, High) with networkQuality's own label filled, the use cases as rows with a status word, and
 * the steps from grade C.
 */
export function speedCardSvg(spec: SpeedCardSpec, width = SPEED_CARD_W): string {
  const pad = 24;
  const inner = width - 2 * pad;
  const parts: string[] = [];
  const done = spec.kind === "done";
  const r = done ? spec.result : null;
  const p = done ? null : spec.progress;
  const head = header(pad, pad + 16, inner, {
    // The worst of grade and speeds: a green header never stands over "Slow, and video calls will stutter".
    tone: r ? worst(rateGrade(r.grade), rateDownload(r.downloadMbps), rateUpload(r.uploadMbps)) : "grey",
    title: r ? speedSentence(r) : "Testing your line",
    sub: r
      ? (spec.kind === "done" && spec.comparison) || "No earlier results on this network to compare with yet."
      : "macOS measures the delay with the line idle, then downloads and then uploads at full speed. The live number is all of this Mac's traffic.",
    // The status lives on the card (no table under it): when it was measured, or how long it has been running.
    chip: r ? (spec.kind === "done" && spec.when) || "Done" : `Running ${Math.round(p!.elapsedS)} s`,
    titleSize: 17,
  });
  parts.push(head.svg);
  let y = pad + 16 + head.height + 22;

  // Three columns.
  const ph = p?.phase;
  const state = (mine: "download" | "upload"): Pick<Column, "status" | "progress" | "focus"> => {
    if (!p) return {};
    const order = ["latency", "download", "upload", "under-load", "done"];
    const at = order.indexOf(ph!);
    const own = order.indexOf(mine);
    // networkQuality -s runs each direction for up to about 10-20 s; the bar shows time in the phase, capped.
    if (at === own || (mine === "upload" && ph === "under-load"))
      return {
        status: `Running ${Math.round(p.phaseS ?? 0)} s`,
        progress: Math.min(0.95, (p.phaseS ?? 0) / 15),
        focus: true,
      };
    return at > own ? { status: "Done", progress: 1 } : { status: "Waiting", progress: 0 };
  };
  const down = r
    ? r.downloadMbps
    : ph === "download"
      ? p!.downMbps
      : ph === "upload" || ph === "under-load"
        ? (p!.downSoFar ?? null)
        : null;
  const up = r ? r.uploadMbps : ph === "upload" || ph === "under-load" ? p!.upMbps : null;
  const cols: Column[] = [
    {
      label: "Download",
      icon: "down",
      value: fmt(down),
      unit: "Mbps",
      tone: r ? rateDownload(down) : undefined,
      ...state("download"),
    },
    {
      label: "Upload",
      icon: "up",
      value: fmt(up),
      unit: "Mbps",
      tone: r ? rateUpload(up) : undefined,
      ...state("upload"),
    },
    {
      label: "Bufferbloat",
      icon: "gauge",
      value: r?.grade ?? "–",
      tone: r ? rateGrade(r.grade) : undefined,
      ...(r ? {} : { status: "After the test", progress: 0 }),
    },
  ];
  if (!done) {
    // Running: two live gauges (log scale 1-1000 Mbps), the phase under each.
    const gw = inner / 2;
    [cols[0], cols[1]].forEach((c, i) => {
      const cx = pad + gw * i + gw / 2;
      const v = c.value === "–" ? null : Number(c.value);
      parts.push(
        gauge(cx, y + 96, 74, gaugeShare(v), c.value, "Mbps", `${c.label}: ${c.status ?? ""}`, Boolean(c.focus)),
      );
    });
    y += 132;
  }
  const cw = inner / 3;
  // Big values that fit a third of the pane: "1000 Mbps" at 32 px in a 460 px card.
  const valueSize = width < 600 ? 32 : 40;
  const extra =
    r && r.idleMs !== null && r.loadedMs !== null
      ? `+${Math.round(Math.max(0, r.loadedMs - r.idleMs))} ms under load`
      : null;
  if (done)
    cols.forEach((c, i) => {
      const x = pad + i * cw + (i ? 18 : 0);
      // Dotted column dividers, like every stat row.
      if (i)
        parts.push(
          `<path d="M${pad + i * cw},${y - 4}V${y + 84}" class="dim" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="0.1 3.5"/>`,
        );
      parts.push(iconLabel(x, y + 8, c.label, c.icon));
      // A dash has no unit: "–", never "– Mbps".
      parts.push(
        valueUnit(
          x,
          y + 54,
          c.value,
          valueSize,
          problem(c.tone) ? "acc" : c.value === "–" ? "sub" : "ink",
          c.value === "–" ? undefined : c.unit,
        ),
      );
      // The lag under load under the grade, in its own line (it never runs into the card's edge).
      if (i === 2 && extra) parts.push(sans(x, y + 78, extra, 12, "sub"));
      if (c.status !== undefined) {
        const bw = cw - 40;
        parts.push(label(x, y + 78, c.status, { cls: c.focus ? "acc" : "sub", size: 11 }));
        parts.push(`<rect x="${x}" y="${y + 86}" width="${bw}" height="3" rx="1.5" class="track"/>`);
        if ((c.progress ?? 0) > 0)
          parts.push(
            `<rect x="${x}" y="${y + 86}" width="${Math.max(3, bw * c.progress!)}" height="3" rx="1.5" class="${c.focus ? "acc" : "sub"}"/>`,
          );
      }
    });
  if (done) y += 112;

  // Responsiveness: three segments, Apple's own label filled.
  parts.push(`<path d="M${pad},${y}H${width - pad}" class="hair" stroke-width="1"/>`);
  y += 26;
  const lvl = r?.rpmLabel ?? null;
  // The accent only for a problem: High responsiveness is drawn in ink.
  const respCls = lvl === "High" ? "ink" : "acc";
  parts.push(
    segBar(pad, y, inner, 3, (i) => (lvl ? RESP_LEVELS[i] === lvl : false), {
      label: "Responsiveness",
      icon: "clock",
      right: r ? (r.rpm ? `${r.rpm} RPM` : "not measured") : "after the test",
      rightAccent: lvl ?? undefined,
      fill: respCls,
      height: 10,
    }),
  );
  y += 26;
  RESP_LEVELS.forEach((l, i) =>
    parts.push(
      label(pad + (i + 0.5) * (inner / 3), y + 14, l, { anchor: "middle", size: 11, cls: lvl === l ? respCls : "sub" }),
    ),
  );
  y += 28;

  // The activities and the steps are their own image and text (a tall image gets cropped in Raycast).
  y -= 12;
  const height = y + pad;
  return svgDoc(width, height, "Speed test", parts.join(""));
}

/** The activities as list rows (the speed test's own words), or "Waiting" while it runs. */
function speedRowSpecs(spec: SpeedCardSpec): ListRowSpec[] {
  const r = spec.kind === "done" ? spec.result : null;
  const ICON = { video: "video", gaming: "game", streaming: "play", downloads: "down" } as const;
  return r
    ? ((spec.kind === "done" && spec.acts) || speedActivities(r)).map((u) => ({
        icon: ICON[u.id],
        title: u.label,
        sub: USE_SUB[u.id](r),
        status: u.text,
        accent: u.verdict === "may-stutter" || u.verdict === "limited",
        // The same row as the website check's rows: a status word over a thin bar.
        progress: u.verdict === "unknown" ? 0 : 1,
      }))
    : (["video", "gaming", "streaming", "downloads"] as const).map((id) => ({
        icon: ICON[id],
        title: { video: "Video calls", gaming: "Gaming", streaming: "4K streaming", downloads: "Big downloads" }[id],
        sub: "Known when the test is done",
        status: "Waiting",
        progress: 0,
      }));
}

/** The activity rows as their own transparent image under the card. */
export function speedRowsSvg(spec: SpeedCardSpec, width = SPEED_CARD_W): string {
  const rows = speedRowSpecs(spec);
  const h = listRowsHeight(width - 16, rows) + 8;
  return svgDoc(width, h, rows.map((x) => `${x.title}: ${x.status}`).join(", "), listRows(8, 4, width - 16, rows));
}

const USE_SUB: Record<Activity["id"], (r: SpeedResult) => string> = {
  // A missing value is a bare "–", never "– Mbps".
  video: (r) => `${mbps(r.uploadMbps)} up, bufferbloat ${r.grade ?? "not measured"}`,
  gaming: (r) =>
    `${r.idleMs === null ? "idle delay –" : `${Math.round(r.idleMs)} ms idle delay`}, bufferbloat ${r.grade ?? "not measured"}`,
  streaming: (r) => `${mbps(r.downloadMbps)} down; 4K needs about 15 Mbps`,
  downloads: (r) => `${mbps(r.downloadMbps)} down; ${lowerFirst(downloadWords(r.downloadMbps))}`,
};
