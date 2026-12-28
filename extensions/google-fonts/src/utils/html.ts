import { escapeMarkdown, image, link } from "@chrismessina/raycast-markdown-kit";
import TurndownService from "turndown";

/** Relative links and images in Google's articles are relative to the site that serves them. */
const BASE = "https://fonts.google.com/";

function absolute(url: string | null): string | undefined {
  if (!url) return undefined;
  try {
    const resolved = new URL(url, BASE);
    return resolved.protocol === "https:" || resolved.protocol === "http:" ? resolved.href : undefined;
  } catch {
    return undefined;
  }
}

const turndown = new TurndownService({
  headingStyle: "atx",
  hr: "---",
  bulletListMarker: "-",
  codeBlockStyle: "fenced",
  emDelimiter: "_",
});

// Turndown escapes `[` as `\\[`, which Raycast renders as math. The kit writes character references instead.
// Only the text itself is escaped: the spaces around it are what separates it from a link or emphasis.
turndown.escape = (text) => {
  const [, before, body, after] = text.match(/^(\s*)([\s\S]*?)(\s*)$/) ?? ["", "", text, ""];
  return body ? `${before}${escapeMarkdown(body, { newlines: "space" })}${after}` : text;
};

turndown.remove(["script", "style", "video", "iframe"]);

// The view's own title is the h1, so the article's headings start one level down.
turndown.addRule("heading", {
  filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
  replacement: (content, node) => {
    const text = content.trim();
    return text ? `\n\n${"#".repeat(Math.min(6, Number(node.nodeName[1]) + 1))} ${text}\n\n` : "";
  },
});

turndown.addRule("image", {
  filter: "img",
  replacement: (_, node) => {
    const el = node as HTMLElement;
    const src = absolute(el.getAttribute("src"));
    return src ? `\n\n${image(src, { alt: el.getAttribute("alt") ?? "" })}\n\n` : "";
  },
});

turndown.addRule("caption", {
  filter: "figcaption",
  replacement: (content) => (content.trim() ? `\n\n_${content.trim()}_\n\n` : ""),
});

turndown.addRule("link", {
  filter: "a",
  replacement: (content, node) => {
    const href = absolute((node as HTMLElement).getAttribute("href"));
    const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
    // A link around an image has no text of its own: keep the image.
    return href && text ? link(text, href) : content;
  },
});

/** Google's descriptions, articles, and designer bios, as markdown a Raycast Detail can show. */
export function htmlToMarkdown(html: string): string {
  return turndown
    .turndown(html)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
