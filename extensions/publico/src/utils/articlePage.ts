import { HTMLElement, Node, NodeType, parse } from "node-html-parser";
import { sidePhotoMarkdown } from "./sidePhoto";

/**
 * Who can read the article: everyone, subscribers only, or unknown when the
 * page doesn't say.
 */
export type ArticleAccess = "free" | "subscribers" | "unknown";

export interface ArticlePage {
  access: ArticleAccess;
  /** The article's text, or "" when the page has none. */
  markdown: string;
  /** Whether something in the article, such as a video, can't be shown here. */
  hasOmissions: boolean;
}

const SITE = "https://www.publico.pt";
// Beside the first paragraphs, so the text starts right under the title.
const MAIN_PHOTO = { width: 270, height: 180, gap: 16 };
const PHOTO_HEIGHT = 240;

// The article's text, and nothing of the page around it, is in this block.
const BODY = "#story-body";
// Público shows this notice where a subscriber article stops for everyone else.
const SUBSCRIBER_NOTICE = "#paywall-disclaimer";

// Not part of the article. A pull quote repeats one of its sentences.
const IGNORED_TAGS = new Set(["script", "style", "noscript", "button", "svg"]);
const IGNORED_CLASSES = [
  "pw-container",
  "pubHolder",
  "social-tools",
  "story__callout--quote",
];
// Part of the article, but nothing Raycast can show as text.
const OMITTED_TAGS = new Set(
  "iframe video audio object embed canvas form table aside".split(" "),
);
const INLINE_TAGS = new Set(
  "a abbr b br cite code em i mark q s small span strong sub sup time u".split(
    " ",
  ),
);
const BLOCK_CONTENT = "img, figure, iframe, video, p, div, ul, ol, table";

/** Escape what markdown would read as formatting. */
function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_[\]<>#$|~&]/g, "\\$&");
}

/** Escape what markdown would read as a list at the start of a paragraph. */
function escapeLineStart(text: string): string {
  return text
    .replace(/^(\d+)([.)])(?=\s)/, "$1\\$2")
    .replace(/^([-+])(?=\s)/, "\\$1");
}

/** A full web address that can sit inside markdown's parentheses, or null. */
function webAddress(raw: string | undefined): string | null {
  if (!raw?.trim()) {
    return null;
  }
  try {
    const url = new URL(raw.trim(), SITE);
    return /^https?:$/.test(url.protocol)
      ? url.href.replace(/\(/g, "%28").replace(/\)/g, "%29")
      : null;
  } catch {
    return null;
  }
}

/**
 * A photo in the middle of the article, about half as tall as the window.
 * `raycast-height` is Raycast's own setting; it is removed before the photo is
 * requested.
 */
function photoMarkdown(raw: string | undefined): string | null {
  const address = webAddress(raw);
  if (!address) {
    return null;
  }
  const url = new URL(address);
  url.searchParams.set("raycast-height", String(PHOTO_HEIGHT));
  return `![](${url.href})`;
}

/** Put marks around text, leaving outer spaces outside: "**bem** agora". */
function wrap(text: string, before: string, after = before): string {
  const inner = text.trim();
  if (!inner) {
    return text;
  }
  const start = text.indexOf(inner);
  return (
    text.slice(0, start) +
    before +
    inner +
    after +
    text.slice(start + inner.length)
  );
}

function tagOf(node: HTMLElement): string {
  return node.tagName?.toLowerCase() ?? "";
}

function isIgnored(node: HTMLElement): boolean {
  return (
    IGNORED_TAGS.has(tagOf(node)) ||
    IGNORED_CLASSES.some((name) => node.classList.contains(name))
  );
}

class Converter {
  hasOmissions = false;

  /** The node's content as markdown blocks, such as paragraphs and lists. */
  blocks(parent: HTMLElement): string[] {
    const out: string[] = [];
    let line = "";
    const flush = () => {
      const text = line.replace(/^(\s|\\\n)+|(\s|\\\n)+$/g, "");
      if (text) {
        out.push(escapeLineStart(text));
      }
      line = "";
    };

    for (const child of parent.childNodes) {
      if (this.isInline(child)) {
        line += this.inline(child);
      } else if (child instanceof HTMLElement) {
        flush();
        out.push(...this.block(child));
      }
    }
    flush();
    return out;
  }

  private isInline(node: Node): boolean {
    if (node.nodeType === NodeType.TEXT_NODE) {
      return true;
    }
    return (
      node instanceof HTMLElement &&
      INLINE_TAGS.has(tagOf(node)) &&
      !node.querySelector(BLOCK_CONTENT)
    );
  }

  private block(node: HTMLElement): string[] {
    const tag = tagOf(node);
    if (isIgnored(node)) {
      return [];
    }
    if (OMITTED_TAGS.has(tag)) {
      this.hasOmissions = true;
      return [];
    }
    if (/^h[1-6]$/.test(tag)) {
      const title = this.line(node);
      return title ? [`### ${title}`] : [];
    }
    if (tag === "ul" || tag === "ol") {
      return this.list(node, tag === "ol");
    }
    if (tag === "blockquote") {
      const quote = this.blocks(node).join("\n\n");
      return quote ? [quote.replace(/^/gm, "> ").replace(/^> $/gm, ">")] : [];
    }
    if (tag === "figcaption") {
      const caption = this.line(node);
      return caption ? [`*${caption}*`] : [];
    }
    if (tag === "img") {
      const photo =
        photoMarkdown(node.getAttribute("src")) ??
        photoMarkdown(node.getAttribute("data-src"));
      return photo ? [photo] : [];
    }
    return this.blocks(node);
  }

  private list(node: HTMLElement, isNumbered: boolean): string[] {
    const items = node.childNodes
      .filter((child) => child instanceof HTMLElement && tagOf(child) === "li")
      .map((child) => this.blocks(child as HTMLElement).join("\n\n"))
      .filter(Boolean)
      .map((item, index) => {
        const marker = isNumbered ? `${index + 1}. ` : "- ";
        return (
          marker + item.replace(/\n(?=.)/g, `\n${" ".repeat(marker.length)}`)
        );
      });
    return items.length ? [items.join("\n")] : [];
  }

  private line(node: HTMLElement): string {
    return node.childNodes
      .map((child) => this.inline(child))
      .join("")
      .replace(/\\\n/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  private inline(node: Node): string {
    if (node.nodeType === NodeType.TEXT_NODE) {
      return escapeMarkdown(node.text.replace(/\s+/g, " "));
    }
    if (!(node instanceof HTMLElement) || isIgnored(node)) {
      return "";
    }
    const tag = tagOf(node);
    if (tag === "br") {
      return "\\\n";
    }
    if (OMITTED_TAGS.has(tag)) {
      this.hasOmissions = true;
      return "";
    }
    const text = node.childNodes.map((child) => this.inline(child)).join("");
    if (tag === "em" || tag === "i") {
      return wrap(text, "*");
    }
    if (tag === "strong" || tag === "b") {
      return wrap(text, "**");
    }
    if (tag === "a") {
      const url = webAddress(node.getAttribute("href"));
      return url ? wrap(text, "[", `](${url})`) : text;
    }
    return text;
  }
}

/** What the page's own data says, which is a boolean or the word for one. */
function statedAccess(root: HTMLElement): ArticleAccess {
  for (const script of root.querySelectorAll(
    'script[type="application/ld+json"]',
  )) {
    try {
      const data: unknown = JSON.parse(script.rawText);
      for (const item of Array.isArray(data) ? data : [data]) {
        const stated = String(item?.isAccessibleForFree).toLowerCase();
        if (stated === "true") return "free";
        if (stated === "false") return "subscribers";
      }
    } catch {
      // Unreadable data says nothing about access.
    }
  }
  return "unknown";
}

/** Read the article out of a publico.pt article page. */
export function parseArticlePage(html: string): ArticlePage {
  const root = parse(html);
  const access = root.querySelector(SUBSCRIBER_NOTICE)
    ? "subscribers"
    : statedAccess(root);
  const body = root.querySelector(BODY);
  if (!body) {
    return { access, markdown: "", hasOmissions: false };
  }
  const converter = new Converter();
  const markdown = converter.blocks(body).join("\n\n");
  return { access, markdown, hasOmissions: converter.hasOmissions };
}

/**
 * Whether the text has no words of its own. Some subscriber articles open with
 * a list of related stories and stop there.
 */
function isOnlyLinks(markdown: string): boolean {
  const rest = markdown.replace(/\[(?:\\.|[^\]\\])*\]\([^)]*\)/g, "");
  return !/\p{L}/u.test(rest);
}

/** Público's photo galleries have their own place in the address. */
function isPhotoGallery(url: string): boolean {
  return url.includes("/fotogaleria/");
}

interface ReaderContent {
  title: string;
  byline: string;
  photoUrl: string | null;
  summary: string;
  /** The article on publico.pt. */
  url: string;
  /** Missing while the page loads, or after a failure. */
  page?: ArticlePage;
  errorMessage?: string | null;
}

/** Everything the reading screen shows. */
export function buildReaderMarkdown(content: ReaderContent): string {
  const { page, errorMessage, summary, url } = content;
  const link = (label: string) => `[${label}](${webAddress(url) ?? SITE})`;
  const text = page?.markdown ?? "";
  const hasText = Boolean(text);
  // Público sends one photo per gallery; the others are only on its page.
  const isGallery = isPhotoGallery(url);
  const readLabel = isGallery
    ? "See all the photos on publico.pt"
    : "Read on publico.pt";

  const ending: string[] = [];
  if (errorMessage) {
    ending.push(
      `Couldn't load the article. ${escapeMarkdown(errorMessage)}`,
      link("Read on publico.pt"),
    );
  } else if (page && !hasText) {
    if (!isGallery) {
      ending.push("Raycast can't show the text of this article.");
    }
    ending.push(link(readLabel));
  } else if (page) {
    if (page.hasOmissions) {
      ending.push(
        "Some parts, such as videos or tables, are only on publico.pt.",
      );
    }
    if (page.access === "subscribers") {
      ending.push(
        "The rest of this article is for Público subscribers.",
        link("Continue on publico.pt"),
      );
    } else if (page.access === "unknown") {
      ending.push(
        "There may be more of this article on publico.pt.",
        link(isGallery ? readLabel : "Continue on publico.pt"),
      );
    } else {
      ending.push(link(readLabel));
    }
  }

  return [
    `# ${escapeMarkdown(content.title)}`,
    escapeMarkdown(content.byline),
    sidePhotoMarkdown(webAddress(content.photoUrl ?? undefined), MAIN_PHOTO),
    isOnlyLinks(text) ? escapeMarkdown(summary) : null,
    text,
    ...(ending.length ? ["---", ...ending] : []),
  ]
    .filter(Boolean)
    .join("\n\n");
}
