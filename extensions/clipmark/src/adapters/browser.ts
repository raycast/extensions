import { getSelectedText } from "@raycast/api";
import { Link, LinkingError } from "../link";
import { readApplication } from "./automation";

export const browsers = new Map([
  ["com.apple.Safari", "Safari"],
  ["com.google.Chrome", "Google Chrome"],
  ["com.microsoft.edgemac", "Microsoft Edge"],
  ["com.brave.Browser", "Brave"],
  ["company.thebrowser.Browser", "Arc"],
]);

function sourceName(page: URL, title: string) {
  if (page.hostname === "github.com" || page.hostname === "www.github.com") {
    const [, owner, repo] = page.pathname.split("/");
    const sections = ["orgs", "users", "settings", "topics", "collections", "marketplace", "features", "sponsors"];
    if (owner && repo && !sections.includes(owner) && /^[\w.-]+$/.test(repo)) return `${owner}/${repo}`;
  }
  return title.length <= 80 ? title : page.hostname;
}

function fragmentText(text: string) {
  // Hyphens and commas delimit parts of a text directive.
  return encodeURIComponent(text).replace(/[-!'()*]/g, (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase());
}

function textRange(selection: string, wordCount = 8) {
  const lines = selection
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 1 && Array.from(selection).length <= 240) return [selection];

  // An exact match cannot cross block boundaries. Keep both ends, including for text without spaces.
  const start = lines[0].split(/\s+/).slice(0, wordCount).join(" ");
  const end = lines[lines.length - 1].split(/\s+/).slice(-wordCount).join(" ");
  return [Array.from(start).slice(0, 96).join(""), Array.from(end).slice(-96).join("")];
}

function textDirectives(selection: string) {
  const normalized = selection
    .replace(/[\u2028\u2029]/g, "\n")
    .replace(/[^\S\r\n]+/g, " ")
    .trim();
  const ranges = [textRange(normalized)];
  // Browsers require word boundaries. A second, overlapping match stays inside the selected text
  // even when the first or last word was only partially selected.
  const leading = normalized.replace(/\s+\S*[\p{L}\p{M}\p{N}]$/u, "");
  const inner = leading.replace(/^[\p{L}\p{M}\p{N}]\S*\s+/u, "");
  if (inner !== normalized) {
    const fallback = textRange(inner, 4);
    // Two substantial words can identify a continuous phrase. A range needs more context because
    // the browser can match its endpoints in unrelated paragraphs.
    const match = fallback.join(" ");
    const words = match.split(" ");
    const phrase = fallback.length === 1 && words.filter((word) => /[\p{L}\p{N}]{4}/u.test(word)).length >= 2;
    if (phrase || (match.length >= 20 && words.length >= 3)) {
      ranges.push(fallback);
    } else if (
      ranges[0].length === 1 &&
      leading !== normalized &&
      /[.,;:!?，。；：！？]$/u.test(leading) &&
      leading.split(" ").length >= 3
    ) {
      // A short selection like "At its core, AI" still contains a clause ending at a known boundary.
      ranges.push([leading]);
    }
  }
  return ranges.map((range) => "text=" + range.map(fragmentText).join(","));
}

function replaceTextDirectives(url: string, replacements: string[]) {
  const hash = url.indexOf("#");
  const marker = hash < 0 ? -1 : url.indexOf(":~:", hash);
  const page = marker < 0 ? url : url.slice(0, marker);
  const current = marker < 0 ? [] : url.slice(marker + 3).split("&");
  const other = current.filter((part) => !part.startsWith("text="));
  if (!replacements.length && other.length === current.length) return url;
  const directives = [...other.filter(Boolean), ...replacements];
  if (!directives.length) return marker === hash + 1 ? url.slice(0, hash) : page;
  return page + (hash < 0 ? "#" : "") + ":~:" + directives.join("&");
}

export function highlightUrl(url: string, selection: string) {
  return replaceTextDirectives(url, selection.trim() ? textDirectives(selection) : []);
}

export async function browserTab(bundleId: string) {
  const safari = bundleId === "com.apple.Safari";
  const tab = await readApplication<{ title: string; url: string } | null>(
    bundleId,
    `if (!app.windows.length) return null;
       const tab = app.windows[0].${safari ? "currentTab" : "activeTab"}();
       return { title: tab.${safari ? "name" : "title"}(), url: tab.url() };`,
  );
  if (!tab?.url || !/^https?:\/\//i.test(tab.url) || !URL.canParse(tab.url)) {
    throw new LinkingError("Open an HTTP or HTTPS webpage first.");
  }
  const parsed = new URL(tab.url);
  if (parsed.username || parsed.password)
    throw new LinkingError("Clipmark cannot copy a URL with embedded login details.");
  return { url: tab.url, title: tab.title?.trim() || parsed.hostname, domain: parsed.hostname };
}

export async function browserLinks(bundleId: string, app: string): Promise<Link[]> {
  const [tab, selected] = await Promise.all([browserTab(bundleId), getSelectedText().catch(() => "")]);
  // A tab opened from a quotation may still carry its highlights after the selection is cleared.
  const url = replaceTextDirectives(tab.url, []);
  const { title, domain } = tab;
  const page = { app, url, domain, title, source: sourceName(new URL(url), title) };
  const selection = selected.trim();
  if (!selection || selection === url || selection === tab.url) return [{ ...page, kind: "page" }];
  return [
    {
      ...page,
      kind: "selection",
      selection,
      highlightUrl: highlightUrl(url, selection),
    },
  ];
}
