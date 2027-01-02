import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import TurndownService from "turndown";

export interface Article {
  title?: string;
  byline?: string;
  siteName?: string;
  excerpt?: string;
  /** Article body converted to Markdown, for the clipping. */
  markdown: string;
  /** Article body as plain text, for the summarizer. */
  text: string;
}

const FETCH_TIMEOUT_MS = 20_000;

const turndown = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
  bulletListMarker: "-",
  emDelimiter: "*",
});

export async function fetchPage(url: string): Promise<{ html: string; finalUrl: string }> {
  const response = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      // Some sites refuse requests without a browser-like user agent.
      "User-Agent": "Mozilla/5.0 (compatible; ObsidianClippings/2.0)",
      Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
    },
  });
  if (!response.ok) {
    throw new Error(`The page returned HTTP ${response.status}.`);
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType && !/html|xml/i.test(contentType)) {
    throw new Error(`The page isn't HTML (${contentType.split(";")[0]}).`);
  }
  return { html: await response.text(), finalUrl: response.url || url };
}

/** Rewrites relative links and image sources so they still work from inside the vault. */
function absolutizeUrls(document: Document, baseUrl: string) {
  const base = document.querySelector("base[href]")?.getAttribute("href");
  const effectiveBase = base ? new URL(base, baseUrl).href : baseUrl;

  for (const [selector, attribute] of [
    ["a[href]", "href"],
    ["img[src]", "src"],
    ["source[src]", "src"],
    ["video[src]", "src"],
    ["audio[src]", "src"],
  ] as const) {
    for (const element of Array.from(document.querySelectorAll(selector))) {
      const value = element.getAttribute(attribute);
      if (!value || value.startsWith("#") || /^(data|mailto|tel|javascript):/i.test(value)) continue;
      try {
        element.setAttribute(attribute, new URL(value, effectiveBase).href);
      } catch {
        // Leave URLs that can't be parsed as they are.
      }
    }
  }
}

/** Extracts the main article from a page with Mozilla Readability. Returns null if no article was found. */
export function extractArticle(html: string, pageUrl: string): Article | null {
  const { document } = parseHTML(html);
  absolutizeUrls(document as unknown as Document, pageUrl);

  const parsed = new Readability(document as unknown as Document).parse();
  if (!parsed?.content || !parsed.textContent?.trim()) return null;

  return {
    title: parsed.title ?? undefined,
    byline: parsed.byline ?? undefined,
    siteName: parsed.siteName ?? undefined,
    excerpt: parsed.excerpt ?? undefined,
    markdown: turndown.turndown(parsed.content).trim(),
    text: parsed.textContent.replace(/\n{3,}/g, "\n\n").trim(),
  };
}

export async function fetchArticle(url: string): Promise<Article | null> {
  const { html, finalUrl } = await fetchPage(url);
  return extractArticle(html, finalUrl);
}
