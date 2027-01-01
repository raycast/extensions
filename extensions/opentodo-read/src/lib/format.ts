import TurndownService from "turndown";
import type { Article, Kept, Stats } from "./read";

// Pictures are left out: they need the API token, or would tell the source who reads.
const converter = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-" });
// An added rule, since the built-in one for pictures goes before remove().
converter.addRule("media", {
  filter: ["img", "picture", "video", "audio", "iframe", "script", "style"],
  replacement: () => "",
});
const address = (node: unknown) => {
  const { nodeName, getAttribute } = node as { nodeName: string; getAttribute(name: string): string | null };
  return nodeName === "A" ? (getAttribute.call(node, "href") ?? "").trim() : "";
};
// The built-in rule lets a crafted address or title end the link, and what follows could be a picture.
converter.addRule("link", {
  filter: (node) => !!address(node),
  replacement: (content, node) => {
    const href = address(node);
    const safe = href.replace(/[\s<>()\\]/g, (c: string) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`);
    return content.trim() && `[${content}](${safe})`;
  },
});
// Turndown leaves these two alone, but "!" before a link makes a picture, and "<" can begin an HTML one.
const escapeText = converter.escape.bind(converter);
converter.escape = (text) => escapeText(text).replace(/[!<]/g, "\\$&");
export const htmlToMarkdown = (html: string) => converter.turndown(html).trim();

/** Text from a source, as text: no headings, links, or pictures of its own. */
export const escapeMarkdown = (text: string) => text.replace(/[\\`*_{}[\]<>#|~!]/g, "\\$&");

/** Markdown an AI wrote, without pictures: the text it read could have made it add one. */
export const withoutPictures = (markdown: string) => markdown.replace(/!+(?=\[)/g, "").replace(/<(?=img)/gi, "&lt;");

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

/** The first valid web address in a text, or undefined. */
export function findUrl(text: string | undefined): string | undefined {
  const trimmed = text?.trim() ?? "";
  let found = trimmed.match(/https?:\/\/[^\s<>"]+/i)?.[0];
  if (found) {
    // A closing bracket without its opening one belongs to the text around, as in a Markdown link.
    let depth = 0;
    const end = [...found].findIndex((c) => (depth += c === "(" ? 1 : c === ")" ? -1 : 0) < 0);
    if (end >= 0) found = found.slice(0, end);
    found = found.replace(/'+$/, "");
  } else if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(trimmed)) found = `https://${trimmed}`;
  return found && URL.canParse(found) ? found : undefined;
}
