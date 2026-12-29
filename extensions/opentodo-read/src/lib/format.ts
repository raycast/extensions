import TurndownService from "turndown";
import type { Article, Kept, Stats } from "./read";

// Pictures are left out: they need the API token, or would tell the source who reads.
const converter = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-" });
// An added rule, since the built-in one for pictures goes before remove().
converter.addRule("media", {
  filter: ["img", "picture", "video", "audio", "iframe", "script", "style"],
  replacement: () => "",
});
export const htmlToMarkdown = (html: string) => converter.turndown(html).trim();

/** Text from a source, as text: no headings, links, or pictures of its own. */
export const escapeMarkdown = (text: string) => text.replace(/[\\`*_{}[\]<>#|~!]/g, "\\$&");

export function articleMarkdown(article: Article): string {
  const text = article.content ? htmlToMarkdown(article.content) : escapeMarkdown(article.summary);
  return `# ${escapeMarkdown(article.title)}\n\n${text || "_This article has no text. Load the full page or open it in the browser._"}`;
}

export function keptMarkdown(kept: Kept): string {
  const parts = [`# ${escapeMarkdown(kept.title)}`];
  if (kept.note) parts.push(`**Note:** ${escapeMarkdown(kept.note)}`);
  if (kept.marks.length > 0) {
    parts.push("## Highlights");
    for (const mark of kept.marks) {
      parts.push(`> ${escapeMarkdown(mark.quote).replace(/\n/g, "\n> ")}`);
      if (mark.note) parts.push(escapeMarkdown(mark.note));
    }
  }
  if (kept.content) parts.push("---", htmlToMarkdown(kept.content));
  return parts.join("\n\n");
}

export function minutesText(minutes: number): string {
  const whole = Math.round(minutes);
  return whole < 60 ? `${whole} min` : `${Math.floor(whole / 60)} h ${whole % 60} min`;
}

export function statsMarkdown(stats: Stats): string {
  const { totals, before } = stats;
  const row = (name: string, key: keyof Stats["totals"]) => {
    const show = (value: number) => (key === "minutes" ? minutesText(value) : String(value));
    return `| ${name} | ${show(totals[key])} | ${before ? show(before[key]) : "–"} |`;
  };
  const top = [...stats.sources.top].slice(0, 10);
  return [
    "# Reading Statistics",
    "| | This period | Before |\n| --- | --- | --- |",
    row("Arrived", "arrived"),
    row("Opened", "opened"),
    row("Kept", "kept"),
    row("Reading time", "minutes"),
    ...(stats.insights.length > 0
      ? ["\n## What Read Noticed\n", ...stats.insights.map((i) => `- ${escapeMarkdown(i.text)}`)]
      : []),
    ...(top.length > 0
      ? [
          "\n## Top Sources\n",
          "| Source | Arrived | Opened | Time |\n| --- | --- | --- | --- |",
          ...top.map((s) => `| ${escapeMarkdown(s.name)} | ${s.arrived} | ${s.opened} | ${minutesText(s.minutes)} |`),
        ]
      : []),
  ].join("\n");
}

/** When a put-off article comes back, as the API takes it. */
export function laterTime(choice: "tomorrow" | "weekend" | "week" | "someday", now = new Date()): string {
  if (choice === "someday") return "someday";
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 8);
  const days = choice === "tomorrow" ? 1 : choice === "week" ? 7 : (6 - now.getDay() + 7) % 7 || 7;
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

/** The first web address in a text, or undefined. */
export function findUrl(text: string | undefined): string | undefined {
  const trimmed = text?.trim() ?? "";
  const found = trimmed.match(/https?:\/\/[^\s<>"']+/i)?.[0];
  if (found) return found;
  return /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(trimmed) ? `https://${trimmed}` : undefined;
}
