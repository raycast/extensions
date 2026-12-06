/**
 * Pure helpers for the Raycast commands: markdown rendering and question routing.
 * No `@raycast/api` import, so they are unit-testable with node:test.
 */
import { Report, Section, World, isKnownRegion, regionKey, KEY_URL, levelName, levelPlace } from "./lumantir";

export const LOGO_URL =
  "https://raw.githubusercontent.com/lumantir/claude-plugin/main/lumantir/.claude-plugin/icon.png";
export const ACCENT = "#F0A019";
export const LIVE = "#3DD68C";
export const RISK_COLORS = ["#3DD68C", "#A3D977", "#F0A019", "#F0761A", "#D8343A"];
const RISK_DOTS = ["🟢", "🟡", "🟠", "🟠", "🔴"];

/** Color for a risk level from 1 to 5. */
export function riskColor(level: number | null | undefined): string {
  if (level === null || level === undefined || !Number.isFinite(level)) return ACCENT;
  return RISK_COLORS[Math.min(5, Math.max(1, Math.round(level))) - 1];
}

/** "🟠🟠🟠⚫⚫" for risk 3 of 5. */
export function riskDots(level: number | null | undefined, of = 5): string {
  if (level === null || level === undefined || !Number.isFinite(level)) return "⚫".repeat(of);
  const lv = Math.min(of, Math.max(0, Math.round(level)));
  const dot = RISK_DOTS[Math.min(5, Math.max(1, lv)) - 1];
  return dot.repeat(lv) + "⚫".repeat(Math.max(0, of - lv));
}

/** Escape characters that markdown would read as formatting. */
export function md(text: unknown): string {
  return String(text ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/([`*_[\]<>#|])/g, "\\$1")
    .replace(/\r?\n/g, " ");
}

function header(eyebrow: string): string {
  return `![Lumantir](${LOGO_URL}?raycast-width=36&raycast-height=36)  **L U M A N T I R** · ${md(eyebrow)}`;
}

function sectionMarkdown(s: Section): string {
  const out = [`### ${s.locked ? "🔒 " : ""}${md(s.title.toUpperCase())}`];
  if (s.text) out.push(s.locked ? `_${md(s.text)}_` : md(s.text));
  if (s.points.length) out.push(s.points.map((p) => `- ${md(p)}`).join("\n"));
  return out.join("\n\n");
}

/** Markdown for `now()`. */
export function worldToMarkdown(w: World): string {
  const parts = [header("the world now")];
  parts.push(`## ${riskDots(w.riskLevel, w.riskOf)}  Risk ${md(w.riskLevel ?? "?")}/${md(w.riskOf)} ${md(w.riskName)}`);
  if (w.title) parts.push(`# ${md(w.title)}`);
  if (w.answer) parts.push(md(w.answer));
  const levels = w.levels.filter((l) => l.level !== null);
  if (levels.length) {
    parts.push(
      [
        "| What | Where | Level | |",
        "|---|---|---|---|",
        ...levels.map(
          (l) => `| ${md(levelName(l) || "—")} | ${md(levelPlace(l))} | **${md(l.level)}/10** | ${md(l.label)} |`,
        ),
      ].join("\n"),
    );
  }
  if (w.watch.length)
    parts.push(sectionMarkdown({ key: "watch", title: "What to watch", text: "", points: w.watch, locked: false }));
  if (w.forecasts.length) {
    parts.push(
      sectionMarkdown({
        key: "forecasts",
        title: "The Oracle says",
        text: "",
        points: w.forecasts.map((f) => {
          const c = f.chancePct;
          const side = c === null || c === undefined ? "—" : c >= 50 ? `${c}% yes` : `${100 - c}% no`;
          return `${f.question} — ${side}${f.due ? ` (due ${f.due})` : ""}`;
        }),
        locked: false,
      }),
    );
  }
  parts.push(footer(w.updatedAt));
  return parts.join("\n\n");
}

const EYEBROW: Record<Report["kind"], string> = {
  watch: "watching",
  worry: "should I worry about",
  whatif: "what if",
  briefing: "today's briefing",
};

/** Markdown for a report (watch, worry, whatif, briefing). */
export function reportToMarkdown(r: Report): string {
  const parts = [
    header(`${EYEBROW[r.kind]} · ${r.subject}`),
    `# ${md(r.headline)}`,
    ...r.sections.map(sectionMarkdown),
    footer(r.updatedAt),
  ];
  return parts.join("\n\n");
}

/** What a screen answers: the world now, or a routed region/question. */
export type Query = { kind: "now" } | Route;

/** The line that names what was asked, shown at the top of every screen (also while loading and on errors). */
export function queryLabel(q: Query): string {
  return q.kind === "now" ? "the world now" : `${EYEBROW[q.kind]} · ${q.arg}`;
}

/** Markdown shown while the answer is on its way. */
export function loadingMarkdown(label: string): string {
  return header(label);
}

/** Markdown for an error, with the key link when the error is about the key or the plan. */
export function errorToMarkdown(message: string, asked?: string): string {
  const link = message.includes(KEY_URL) ? "" : `\n\n[Get your key](${KEY_URL})`;
  return `${header(asked ? `could not answer · ${asked}` : "could not answer")}\n\n## ${md(message)}${link}`;
}

function footer(updatedAt: string | null): string {
  return `---\n\n🟢 live${updatedAt ? ` · updated ${md(updatedAt)}` : ""} · [lumantir.com](https://lumantir.com)`;
}

// ------------------------------------------------------------------------------------------------------------- routing
export type Route = { kind: "whatif"; arg: string } | { kind: "worry"; arg: string } | { kind: "watch"; arg: string };

const WORRY_PREFIXES = [
  /^should i (?:be )?worr(?:y|ied) (?:about|over)\s+/,
  /^am i (?:right )?to worry about\s+/,
  /^do i (?:need to )?worry about\s+/,
  /^(?:should i )?worry(?:ing)? (?:about|over)\s+/,
  /^worry\s+/,
];

/** Route a plain question: "what if …" → whatif; "worry …" → worry; a known region → watch; anything else → worry. */
export function routeQuestion(question: string): Route {
  const raw = question.trim().replace(/\s+/g, " ");
  const q = raw.replace(/[?!.\s]+$/, "");
  const lower = q.toLowerCase();

  const whatIf = lower.match(/^what (?:if|happens if)\b[\s,:]*/);
  if (whatIf) {
    const rest = q.slice(whatIf[0].length).trim();
    return { kind: "whatif", arg: rest || q };
  }
  if (/\bworr(?:y|ied|ying)\b/.test(lower)) {
    for (const re of WORRY_PREFIXES) {
      const m = lower.match(re);
      if (m) return { kind: "worry", arg: q.slice(m[0].length).trim() || q };
    }
    return { kind: "worry", arg: q };
  }
  const watch = lower.match(/^(?:watch|show me|what'?s (?:up|happening) (?:in|at|on))\s+(?:the )?/);
  if (watch) {
    const rest = q.slice(watch[0].length).trim();
    if (rest) return { kind: "watch", arg: rest };
  }
  if (isKnownRegion(lower)) return { kind: "watch", arg: q };
  const noArticle = lower.replace(/^the /, "");
  if (isKnownRegion(noArticle)) return { kind: "watch", arg: regionKey(noArticle) };
  return { kind: "worry", arg: q };
}
