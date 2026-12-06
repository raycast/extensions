import type { BufferbloatGrade } from "./types";

/**
 * What the connection means for four everyday activities: video calls, gaming, 4K
 * streaming and big downloads, each smooth, may stutter or limited. Every rule and its source is in
 * docs/claims.md; the tests in test/activities.test.ts check each boundary.
 */

export type ActivityId = "video" | "gaming" | "streaming" | "downloads";
export type ActivityVerdict = "smooth" | "may-stutter" | "limited" | "unknown";

/** The reading that decides an activity's verdict, so the verdict can name it and point at its layer. */
export type CauseId = "ping" | "jitter" | "loss" | "upload" | "download" | "grade";

export interface ActivityInput {
  /** Internet round trip (ms), the live median. Null when not measured. */
  pingMs: number | null;
  jitterMs: number | null;
  lossPct: number | null;
  /** Lost packets in the loss sample (one lost ping of ten is not a pattern). */
  lost?: number;
  /** Bufferbloat grade from a recent speed test on this network. */
  grade: BufferbloatGrade | null;
  downMbps: number | null;
  upMbps: number | null;
}

export interface Activity {
  id: ActivityId;
  label: string;
  verdict: ActivityVerdict;
  /** "Smooth", "May stutter", "Limited", "Not measured" (big downloads: "May be slow", "Slow"). */
  text: string;
  /** The reading behind a verdict that isn't smooth, e.g. "upload 2.1 Mbps". */
  cause: CauseId | null;
  /** The reason in words: "Upload is 2.1 Mbps; calls need about 3." */
  reason: string;
  /** The cause's reading in the input (ms, %, Mbps), so a headline names the very same number. */
  value: number | null;
}

const ACTIVITY_LABEL: Record<ActivityId, string> = {
  video: "Video calls",
  gaming: "Gaming",
  streaming: "4K streaming",
  downloads: "Big downloads",
};

const VERDICT_TEXT: Record<ActivityVerdict, string> = {
  smooth: "Smooth",
  "may-stutter": "May stutter",
  limited: "Limited",
  unknown: "Not measured",
};

/** The verdict in words for one activity: downloads never "stutter", they are slow. */
function verdictText(id: ActivityId, verdict: ActivityVerdict): string {
  if (id === "downloads" && verdict === "may-stutter") return "May be slow";
  if (id === "downloads" && verdict === "limited") return "Slow";
  return VERDICT_TEXT[verdict];
}

/** The numbers behind the rules, in one place (sources in docs/claims.md). */
const ACTIVITY_RULES = {
  /** Calls can start to feel delayed from 150 ms round trip (ITU-T G.114's 150 ms is one-way, so this is conservative). */
  video: { pingMay: 150, pingLimited: 300, jitterMay: 30, jitterLimited: 50, upMay: 3, upLimited: 1.2 },
  gaming: { pingMay: 50, pingLimited: 100, jitterMay: 30, jitterLimited: 50 },
  streaming: { downMay: 25, downLimited: 15 },
  downloads: { downMay: 25, downLimited: 10 },
  /** Loss over 1 % (2+ packets) may stutter calls and games; 5 % or more limits them. */
  loss: { may: 1, limited: 5 },
} as const;

const RANK: Record<ActivityVerdict, number> = { smooth: 0, unknown: 0, "may-stutter": 1, limited: 2 };

interface Check {
  verdict: ActivityVerdict;
  cause: CauseId;
  reason: string;
}

/** The input field each cause reads. */
export function causeValue(cause: CauseId | null, i: ActivityInput): number | null {
  switch (cause) {
    case "ping":
      return i.pingMs;
    case "jitter":
      return i.jitterMs;
    case "loss":
      return i.lossPct;
    case "upload":
      return i.upMbps;
    case "download":
      return i.downMbps;
    default:
      return null;
  }
}

/** The reason in words for an activity and its cause, from these readings (one template per pair). */
export function reasonText(id: ActivityId, cause: CauseId, i: ActivityInput): string {
  const what = id === "video" ? "calls" : id === "gaming" ? "games" : "video";
  const v = causeValue(cause, i);
  const n = v === null ? "–" : fmt(v);
  switch (cause) {
    case "ping":
      return id === "gaming"
        ? `The internet answers in ${n} ms; fast games feel it from ${ACTIVITY_RULES.gaming.pingMay} ms.`
        : `The internet answers in ${n} ms; calls can start to feel delayed from ${ACTIVITY_RULES.video.pingMay} ms.`;
    case "jitter":
      return `Answer times jump by ${n} ms; ${what} stutter from ${ACTIVITY_RULES.video.jitterMay} ms.`;
    case "loss":
      return id === "streaming"
        ? `${n} % of packets get lost; video buffers.`
        : `${n} % of packets get lost; ${what} need under 1 %.`;
    case "upload":
      return `Upload is ${n} Mbps; an HD call sends about 3.`;
    case "download":
      return `Download is ${n} Mbps; ${id === "streaming" ? "4K needs about 15 Mbps per stream" : "a 50 GB game takes over 4 hours under 25 Mbps"}.`;
    case "grade":
      return gradeReason(i.grade, what);
  }
}

/** The grade in words: C may stutter, D (red) will stutter, F breaks up. */
function gradeReason(grade: BufferbloatGrade | null, what: string): string {
  if (grade === "F") return `Bufferbloat grade F: ${what} break up whenever something downloads or uploads.`;
  if (grade === "D") return `Bufferbloat grade D: ${what} will stutter while something big downloads or uploads.`;
  return `Bufferbloat grade ${grade ?? "–"}: ${what} may stutter while something big downloads or uploads.`;
}

const fmt = (v: number) => (v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));

/** The worst check wins; at the same level the first one (the order is the priority). */
function decide(checks: (Check | null)[]): Check | null {
  let best: Check | null = null;
  for (const c of checks) if (c && (!best || RANK[c.verdict] > RANK[best.verdict])) best = c;
  return best;
}

function lossCheck(i: ActivityInput, what: string): Check | null {
  if (i.lossPct === null || i.lossPct <= ACTIVITY_RULES.loss.may || (i.lost ?? Infinity) < 2) return null;
  const limited = i.lossPct >= ACTIVITY_RULES.loss.limited;
  return {
    verdict: limited ? "limited" : "may-stutter",
    cause: "loss",
    reason: `${fmt(i.lossPct)} % of packets get lost; ${what} need under 1 %.`,
  };
}

function gradeCheck(grade: BufferbloatGrade | null, what: string): Check | null {
  // D is red like F (diagnose's "Calls will stutter"): only C "may" stutter.
  if (grade === "D") return { verdict: "limited", cause: "grade", reason: gradeReason(grade, what) };
  if (grade === "C")
    return {
      verdict: "may-stutter",
      cause: "grade",
      reason: gradeReason(grade, what),
    };
  if (grade === "F")
    return {
      verdict: "limited",
      cause: "grade",
      reason: `Bufferbloat grade F: ${what} break up whenever something downloads or uploads.`,
    };
  return null;
}

function videoCalls(i: ActivityInput): Activity {
  const R = ACTIVITY_RULES.video;
  const nothing = i.pingMs === null && i.upMbps === null && i.lossPct === null;
  const c = decide([
    lossCheck(i, "calls"),
    i.pingMs !== null && i.pingMs >= R.pingMay
      ? {
          verdict: i.pingMs >= R.pingLimited ? "limited" : "may-stutter",
          cause: "ping",
          reason: `The internet answers in ${fmt(i.pingMs)} ms; calls can start to feel delayed from ${R.pingMay} ms.`,
        }
      : null,
    i.jitterMs !== null && i.jitterMs >= R.jitterMay
      ? {
          verdict: i.jitterMs > R.jitterLimited ? "limited" : "may-stutter",
          cause: "jitter",
          reason: `Answer times jump by ${fmt(i.jitterMs)} ms; calls stutter from ${R.jitterMay} ms.`,
        }
      : null,
    i.upMbps !== null && i.upMbps < R.upMay
      ? {
          verdict: i.upMbps < R.upLimited ? "limited" : "may-stutter",
          cause: "upload",
          reason: `Upload is ${fmt(i.upMbps)} Mbps; an HD call sends about 3.`,
        }
      : null,
    gradeCheck(i.grade, "calls"),
  ]);
  return finish("video", nothing, c, smoothReason("video", i), i);
}

function gaming(i: ActivityInput): Activity {
  const R = ACTIVITY_RULES.gaming;
  const nothing = i.pingMs === null && i.lossPct === null;
  const c = decide([
    lossCheck(i, "games"),
    // The same boundaries as the Internet tile: under 50 ms good, 50 to 100 ms orange, above 100 red.
    i.pingMs !== null && i.pingMs >= R.pingMay
      ? {
          verdict: i.pingMs > R.pingLimited ? "limited" : "may-stutter",
          cause: "ping",
          reason: `The internet answers in ${fmt(i.pingMs)} ms; fast games feel it from ${R.pingMay} ms.`,
        }
      : null,
    i.jitterMs !== null && i.jitterMs >= R.jitterMay
      ? {
          verdict: i.jitterMs > R.jitterLimited ? "limited" : "may-stutter",
          cause: "jitter",
          reason: `Answer times jump by ${fmt(i.jitterMs)} ms; games stutter from ${R.jitterMay} ms.`,
        }
      : null,
    gradeCheck(i.grade, "games"),
  ]);
  return finish("gaming", nothing, c, smoothReason("gaming", i), i);
}

function downloadActivity(id: "streaming" | "downloads", i: ActivityInput): Activity {
  const R = ACTIVITY_RULES[id];
  const need =
    id === "streaming" ? "4K needs about 15 Mbps per stream" : "a 50 GB game takes over 4 hours under 25 Mbps";
  const c = decide([
    i.downMbps !== null && i.downMbps < R.downMay
      ? {
          verdict: i.downMbps < R.downLimited ? "limited" : "may-stutter",
          cause: "download",
          reason: `Download is ${fmt(i.downMbps)} Mbps; ${need}.`,
        }
      : null,
    // Heavy loss slows every download (TCP backs off).
    id === "streaming" && i.lossPct !== null && i.lossPct >= ACTIVITY_RULES.loss.limited && (i.lost ?? Infinity) >= 2
      ? { verdict: "may-stutter", cause: "loss", reason: `${fmt(i.lossPct)} % of packets get lost; video buffers.` }
      : null,
  ]);
  return finish(id, i.downMbps === null, c, smoothReason(id, i), i);
}

function smoothReason(id: ActivityId, i: ActivityInput): string {
  switch (id) {
    case "video":
      return i.upMbps !== null
        ? `${fmt(i.upMbps)} Mbps up and ${i.pingMs !== null ? `${fmt(i.pingMs)} ms` : "a quick"} round trip.`
        : `${i.pingMs !== null ? `${fmt(i.pingMs)} ms round trip` : "Steady answers"}; run a speed test to check the upload.`;
    case "gaming":
      return i.pingMs !== null ? `${fmt(i.pingMs)} ms round trip, steady.` : "Steady answers.";
    case "streaming":
      return i.downMbps !== null ? `${fmt(i.downMbps)} Mbps down; 4K needs about 15.` : "Run a speed test to check.";
    case "downloads":
      return i.downMbps !== null ? `${fmt(i.downMbps)} Mbps down.` : "Run a speed test to check.";
  }
}

function finish(id: ActivityId, unknown: boolean, c: Check | null, smooth: string, i: ActivityInput): Activity {
  if (unknown && !c)
    return {
      id,
      label: ACTIVITY_LABEL[id],
      verdict: "unknown",
      text: VERDICT_TEXT.unknown,
      cause: null,
      reason: smooth,
      value: null,
    };
  const verdict = c?.verdict ?? "smooth";
  return {
    id,
    label: ACTIVITY_LABEL[id],
    verdict,
    text: verdictText(id, verdict),
    cause: c?.cause ?? null,
    // One template per activity and cause, from the same readings as the headline (never two numbers).
    reason: c ? reasonText(id, c.cause, i) : smooth,
    value: causeValue(c?.cause ?? null, i),
  };
}

/** The four activities, in this order: video calls, gaming, 4K streaming, big downloads. */
export function activities(i: ActivityInput): Activity[] {
  return [videoCalls(i), gaming(i), downloadActivity("streaming", i), downloadActivity("downloads", i)];
}

/** The activity that is limited most (limited before may stutter; ties in list order), or null when all are fine. */
export function worstActivity(list: Activity[]): Activity | null {
  let worst: Activity | null = null;
  for (const a of list) if (RANK[a.verdict] > 0 && (!worst || RANK[a.verdict] > RANK[worst.verdict])) worst = a;
  return worst;
}

/** "Video calls, gaming and 4K streaming". */
export function joinLabels(list: Activity[]): string {
  const names = list.map((a, i) => (i === 0 ? a.label : a.label.charAt(0).toLowerCase() + a.label.slice(1)));
  // "4K streaming" keeps its capital K either way.
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
