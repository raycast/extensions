import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import { decodeHtml } from "../charset.js";
import { htmlToMarkdownBlocks } from "../html-markdown.js";
import { LinkContext, LinkFact, LinkLoadError, mapLinks } from "../link-context.js";
import { type AsVisitor, HttpError, safeFetch } from "../safe-fetch.js";

// Web pages and articles: fetched with safeFetch (never the local network),
// decoded with their own charset, the main text found by Mozilla Readability
// (Firefox's Reader View) on a linkedom document and kept as Markdown blocks
// (headings, lists, tables, code and links survive), and the title, site,
// author, dates, tags and structured data (a product's price, a recipe's
// times, an event's date) taken from OpenGraph, JSON-LD and the <title>.
// A link to a text or Markdown file is read as it is.

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
/** Less text than this is a login wall, a JavaScript app or an error page, not an article. */
const MIN_TEXT = 200;
const WORDS_PER_MINUTE = 200;
const UNREADABLE = `Couldn't extract at least ${MIN_TEXT} characters of article text. The page may be short or require JavaScript.`;
const ACCESS = "This page needs a login or a subscription to read. Open it in your browser.";
/** A sign-in or subscribe address, where a site sends you instead of the page. */
const ACCESS_PATH = /(^|\/)(log-?in|sign-?in|sso|auth|subscribe|paywall)(\/|$)/i;

/**
 * True for a login or paywall page served with HTTP 200: the site's paywall
 * markup (schema.org `isAccessibleForFree: false`) or a sign-in or subscribe
 * address after redirects. A password field alone doesn't count — public pages
 * put sign-in boxes in their headers. Only asked when the page has no readable
 * text, so a metered paywall that sends the article is still read.
 */
function behindAccessWall(ld: Json[], url: string): boolean {
  if (ld.some((o) => String(o.isAccessibleForFree).toLowerCase() === "false")) return true;
  try {
    const { hostname, pathname } = new URL(url);
    return ACCESS_PATH.test(pathname) || /^(login|signin|accounts?|auth|sso)\./i.test(hostname);
  } catch {
    return false;
  }
}

/** Elements that hold a paragraph of text; the innermost ones are kept. */
const BLOCKS = "p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, figcaption, dd, dt, td";

type Doc = ReturnType<typeof parseHTML>["document"];
type Json = Record<string, unknown>;

const clean = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

function metaContent(document: Doc, ...selectors: string[]): string | undefined {
  for (const selector of selectors) {
    const value = clean(document.querySelector(selector)?.getAttribute("content"));
    if (value) return value;
  }
  return undefined;
}

/** Schema.org objects from every JSON-LD block, `@graph`s flattened. */
function jsonLd(document: Doc): Json[] {
  const out: Json[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") {
      out.push(value as Json);
      if ("@graph" in value) visit((value as Json)["@graph"]);
    }
  };
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      visit(JSON.parse(script.textContent ?? ""));
    } catch {
      /* broken JSON-LD — ignore it */
    }
  }
  return out;
}

const isArticle = (o: Json) =>
  [o["@type"]].flat().some((t) => typeof t === "string" && /Article|BlogPosting|Report|NewsArticle/.test(t));

function names(value: unknown): string | undefined {
  const list = [value]
    .flat()
    .map((a) => (typeof a === "string" ? a : typeof a === "object" && a ? (a as Json).name : undefined))
    .filter((n): n is string => typeof n === "string" && !!n.trim());
  return list.length ? list.map(clean).join(", ") : undefined;
}

function isoDate(value: string | undefined): string | undefined {
  return /^\d{4}-\d{2}-\d{2}/.exec(value ?? "")?.[0];
}

const ofType = (o: Json, pattern: RegExp) => [o["@type"]].flat().some((t) => typeof t === "string" && pattern.test(t));

/** A JSON-LD value as one line of text: a string, a number, or the `name` of an object. */
function plain(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return clean(String(value)).slice(0, 200);
  if (value && typeof value === "object" && !Array.isArray(value)) return plain((value as Json).name);
  return "";
}

/** `PT1H30M` → `1 h 30 min`; anything else as it is. */
function duration(value: unknown): string {
  const text = plain(value);
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:\d+(?:\.\d+)?S)?$/i.exec(text);
  if (!m || !(m[1] || m[2] || m[3])) return text;
  const hours = Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0);
  return [hours ? `${hours} h` : "", m[3] && Number(m[3]) ? `${Number(m[3])} min` : ""].filter(Boolean).join(" ");
}

/** `https://schema.org/InStock` → `In stock`. */
function availability(value: unknown): string {
  const name = plain(value).split("/").pop() ?? "";
  return name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^(\w)(.*)$/, (_, a: string, b: string) => a + b.toLowerCase());
}

/**
 * What a page says about itself in schema.org data beyond the article's
 * byline: a product's brand, price and stock, a rating, a recipe's times and
 * yield, an event's dates and place. On a shop or a recipe page this is often
 * all there is to read: the text itself is drawn by JavaScript.
 */
export function structuredFacts(ld: Json[]): LinkFact[] {
  const facts: LinkFact[] = [];
  const add = (label: string, value: string) => {
    if (value && !facts.some((f) => f.label === label)) facts.push({ label, value });
  };
  for (const o of ld) {
    if (ofType(o, /^(Product|ProductGroup|SoftwareApplication|Book|Movie|VideoGame)$/)) {
      add("Brand", plain(o.brand));
      const offer = ([o.offers].flat()[0] ?? {}) as Json;
      const currency = plain(offer.priceCurrency);
      const price = plain(offer.price) || [plain(offer.lowPrice), plain(offer.highPrice)].filter(Boolean).join("–");
      add("Price", [price, price ? currency : ""].filter(Boolean).join(" "));
      add("Availability", availability(offer.availability));
    }
    if (o.aggregateRating && typeof o.aggregateRating === "object") {
      const rating = o.aggregateRating as Json;
      const value = plain(rating.ratingValue);
      const count = plain(rating.ratingCount) || plain(rating.reviewCount);
      if (value) add("Rating", `${value} of ${plain(rating.bestRating) || "5"}${count ? ` (${count} ratings)` : ""}`);
    }
    if (ofType(o, /^Recipe$/)) {
      add("Prep time", duration(o.prepTime));
      add("Cook time", duration(o.cookTime));
      add("Total time", duration(o.totalTime));
      add("Yield", plain([o.recipeYield].flat()[0]));
    }
    if (ofType(o, /Event$/)) {
      add("Starts", plain(o.startDate));
      add("Ends", plain(o.endDate));
      const place = ([o.location].flat()[0] ?? {}) as Json;
      add("Location", plain(place) || plain(place.address));
    }
  }
  return facts;
}

/** The page's own tags: its section, `article:tag`s and keywords, each once. */
function tagsOf(document: Doc, article: Json | undefined): string[] {
  const listed = (value: unknown): string[] =>
    [value].flat().flatMap((v) => (typeof v === "string" ? v.split(",") : []));
  const metas: string[] = [];
  for (const el of document.querySelectorAll('meta[property="article:tag"]')) {
    metas.push(el.getAttribute("content") ?? "");
  }
  const all = [
    metaContent(document, 'meta[property="article:section"]') ?? "",
    ...metas.flatMap((tag) => tag.split(",")),
    ...listed(article?.keywords),
    ...listed(metaContent(document, 'meta[name="keywords"]')),
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of all) {
    const tag = clean(raw);
    const key = tag.toLowerCase();
    if (!tag || tag.length > 40 || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out.slice(0, 20);
}

/** "Headline - Site" → "Headline" when the suffix is the site's name. */
function withoutSiteSuffix(title: string, site: string | undefined): string {
  if (!site) return title;
  for (const separator of [" - ", " | ", " – ", " — ", " · "]) {
    if (title.endsWith(`${separator}${site}`)) return title.slice(0, -(separator.length + site.length)).trim();
  }
  return title;
}

/**
 * The article's text blocks, in reading order. Each block gives its own text —
 * what isn't inside a block nested in it — so nothing is read twice, and a
 * list item keeps its line when it also holds a nested list
 * (`<li>Fruits<ul><li>Apple</li></ul></li>`).
 */
function paragraphsOf(html: string): string[] {
  const { document } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  const out: string[] = [];
  for (const block of document.querySelectorAll(BLOCKS)) {
    let own = "";
    for (const child of block.childNodes) {
      const element =
        child.nodeType === 1
          ? (child as unknown as { matches(selector: string): boolean; querySelector(selector: string): unknown })
          : undefined;
      // A nested block, or a wrapper around one, is read on its own turn.
      if (element && (element.matches(BLOCKS) || element.querySelector(BLOCKS))) own += " ";
      else own += child.textContent ?? "";
    }
    const text = clean(own);
    if (text && text !== out.at(-1)) out.push(text);
  }
  if (out.length === 0) {
    const text = clean(document.body?.textContent);
    if (text) out.push(text);
  }
  return out;
}

function stripHash(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    return u.toString();
  } catch {
    return url;
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** A fetched page as a LinkContext. Pure: `html` is already decoded. */
export function parsePage(html: string, url: string, now = Date.now()): LinkContext {
  return readArticle(html, url, now).ctx;
}

/**
 * The page without what never holds its text: scripts (except JSON-LD, read
 * for the title and author), styles, inline SVG, templates and comments
 * (`<noscript>` stays: Readability takes lazy-loaded images from it). A
 * news page is often megabytes of these, and parsing them into a DOM and
 * walking it again in Readability froze the command for seconds.
 */
export function slimHtml(html: string): string {
  // Scripts before comments: a script can hold `<!--` as text.
  // The tag's name must end there: `<svg-icon>` and `<style-guide>` are a page's
  // own elements, and reading them as `<svg>` would take out everything up to
  // the next `</svg>`, the article with it.
  return html
    .replace(/<script(?=[\s/>])([^>]*)>[\s\S]*?<\/script\s*>/gi, (whole, attrs: string) =>
      /application\/ld\+json/i.test(attrs) ? whole : "",
    )
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(style|svg|template)(?=[\s/>])[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
}

/** The tags a head starts with, where the page doesn't say where it ends. */
const HEAD_START =
  /^(?:\s*(?:<(?:meta|link|base)(?=[\s/>])[^>]*>|<(title|style|script|noscript)(?=[\s>])[^>]*>[\s\S]*?<\/\1\s*>))*/i;

/**
 * The page with the `<head>` and `<body>` a browser would add: both may be left out, and the parser used here doesn't
 * put them back, so such a page's text would be in neither. A page with both is left as it is.
 */
export function withHeadAndBody(html: string): string {
  const body = /<body(?=[\s>])[^>]*>/i.exec(html);
  if ((body && /<head(?=[\s>])/i.test(html)) || /<frameset(?=[\s>])/i.test(html)) return html;
  const root = /<html(?=[\s>])[^>]*>/i.exec(html);
  const from = root ? root.index + root[0].length : (/^\s*<!doctype[^>]*>/i.exec(html)?.[0].length ?? 0);
  const unwrap = (part: string) => part.replace(/<\/?(?:html|head|body)(?=[\s>])[^>]*>/gi, "");
  const rest = unwrap(html.slice(body ? body.index + body[0].length : from));
  const start = body ? unwrap(html.slice(from, Math.max(from, body.index))) : (HEAD_START.exec(rest)?.[0] ?? "");
  const text = body ? rest : rest.slice(start.length);
  return `<!doctype html>${root?.[0] ?? "<html>"}<head>${start}</head>${body?.[0] ?? "<body>"}${text}</body></html>`;
}

/**
 * Readability leaves out what is named like a page's header, by its class, and a data table can be named so for its
 * heading cells (Wikipedia's `plainrowheaders` and `sticky-header`): such a class goes, the table stays.
 */
function keepDataTables(document: Doc): void {
  for (const table of document.querySelectorAll("table[class]")) {
    const names: string[] = (table.getAttribute("class") ?? "").split(/\s+/);
    if (!table.querySelector("th") || !names.some((name) => /header/i.test(name))) continue;
    table.setAttribute("class", names.filter((name) => !/header/i.test(name)).join(" "));
  }
}

/** What beside a heading is not text of the page: a link to the heading itself (`#`, `¶`) and Wikipedia's `[edit]`. */
const HEADING_MARK = /^[\s#¶§\u{1F517}]*$/u;
const EDIT_LINK = /(?:^|\s)mw-editsection(?:\s|$)/;

/**
 * Readability removes a `div` that holds nothing but a heading, and the heading with it: every heading of a GitHub
 * README is wrapped so, beside its permalink. The heading takes the wrapper's place.
 */
function keepWrappedHeadings(document: Doc): void {
  for (const heading of document.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
    for (let depth = 0; depth < 3; depth++) {
      const wrapper = heading.parentElement;
      if (wrapper?.localName !== "div") break;
      let alone = true;
      // Looked at one by one, to stop at the first real content: a wrapper can be the whole article.
      for (const node of wrapper.childNodes) {
        if (node === heading || node.nodeType === 8) continue;
        const element = node.nodeType === 1 ? (node as unknown as typeof heading) : undefined;
        if (element && EDIT_LINK.test(element.getAttribute("class") ?? "")) continue;
        alone =
          HEADING_MARK.test(node.textContent ?? "") &&
          !element?.matches("img, picture, video, audio, iframe, table") &&
          !element?.querySelector("img, picture, video, audio, iframe, table");
        if (!alone) break;
      }
      if (!alone) break;
      wrapper.replaceWith(heading);
    }
  }
}

/** Most elements Readability walks; a page past it (an endless feed) is read from its first part. */
const MAX_ELEMENTS = 30_000;

/**
 * Readability's article, or null. A document past `MAX_ELEMENTS` loses its
 * tail first: Readability itself would refuse it outright (`maxElemsToParse`)
 * and leave the page with no text at all.
 */
function parseReadable(document: Doc) {
  const all = document.querySelectorAll("body *");
  if (all.length > MAX_ELEMENTS) {
    for (let i = all.length - 1; i >= MAX_ELEMENTS; i--) {
      const el = all[i] as unknown as { remove(): void; isConnected?: boolean };
      if (el.isConnected !== false) el.remove();
    }
  }
  keepDataTables(document);
  keepWrappedHeadings(document);
  try {
    // Classes stay: a code block's language is one (`language-sh`), and nothing here renders the HTML.
    return new Readability(document as unknown as Document, { charThreshold: MIN_TEXT, keepClasses: true }).parse();
  } catch (error) {
    console.error("Readability couldn't read the page", error);
    return null;
  }
}

/**
 * A page's context together with its article as HTML (Readability's output),
 * for saving it as Markdown. `markdown` is set instead for a link to a text or
 * Markdown file: the file's own text, ready to save.
 */
export type PageArticle = { ctx: LinkContext; articleHtml: string; markdown?: string };

/** `parsePage`, keeping the article's HTML. `articleHtml` is empty when the page has no readable text. */
export function readArticle(html: string, url: string, now = Date.now()): PageArticle {
  const { document } = parseHTML(withHeadAndBody(slimHtml(html)));
  // Metadata first: Readability rewrites the document it reads.
  const ld = jsonLd(document);
  const article = ld.find(isArticle);
  const site =
    metaContent(document, 'meta[property="og:site_name"]', 'meta[name="application-name"]') ??
    names((article?.publisher as Json | undefined)?.name) ??
    names(ld.find((o) => o["@type"] === "WebSite")?.name) ??
    hostOf(url);
  const documentTitle = clean(document.querySelector("title")?.textContent);
  const headline = typeof article?.headline === "string" ? clean(article.headline) : "";
  const ldName = typeof article?.name === "string" ? clean(article.name) : "";
  // Some sites (Wikipedia) put a one-line description in `headline` and the real
  // title in `name`: trust `name` when the page's own <title> starts with it.
  const namedByTitle = !!ldName && ldName !== headline && documentTitle.toLowerCase().startsWith(ldName.toLowerCase());
  const rawTitle =
    (namedByTitle ? ldName : headline) ||
    metaContent(document, 'meta[property="og:title"]', 'meta[name="twitter:title"]') ||
    documentTitle;
  const author =
    names(article?.author) ??
    metaContent(document, 'meta[name="author"]', 'meta[property="article:author"]:not([content^="http"])');
  const published = isoDate(
    (typeof article?.datePublished === "string" ? article.datePublished : undefined) ??
      metaContent(document, 'meta[property="article:published_time"]', 'meta[itemprop="datePublished"]') ??
      document.querySelector("time[datetime]")?.getAttribute("datetime") ??
      undefined,
  );
  const description = metaContent(
    document,
    'meta[property="og:description"]',
    'meta[name="description"]',
    'meta[name="twitter:description"]',
  );
  const image = metaContent(document, 'meta[property="og:image"]', 'meta[name="twitter:image"]');
  const language = clean(document.documentElement?.getAttribute("lang")) || undefined;
  const modified = isoDate(
    (typeof article?.dateModified === "string" ? article.dateModified : undefined) ??
      metaContent(document, 'meta[property="article:modified_time"]', 'meta[itemprop="dateModified"]'),
  );
  const tags = tagsOf(document, article);
  const structured = structuredFacts(ld);
  const walled = behindAccessWall(ld, url);

  const readable = parseReadable(document);
  // The plain text decides whether there is an article at all, and counts its words.
  const plainText = readable?.content ? paragraphsOf(readable.content) : [];
  const words = plainText.join(" ").split(/\s+/).filter(Boolean).length;
  let paragraphs: string[] = [];
  let markdown = false;
  if (readable?.content && plainText.join(" ").length >= MIN_TEXT) {
    // What the chat reads: the article as Markdown, so a table keeps its rows,
    // code its lines, and a link its address. Images are their descriptions.
    // A link to another place on the same page (a footnote mark, a contents entry) leads nowhere for a reader of the text.
    const here = stripHash(url);
    const blocks = htmlToMarkdownBlocks(readable.content, url, { images: "alt" })
      .map((block) => mapLinks(block, (text, address, whole) => (address.split("#")[0] === here ? text : whole)))
      .filter((block) => block.trim());
    markdown = blocks.length > 0;
    paragraphs = markdown ? blocks : plainText;
  }

  const title = withoutSiteSuffix(rawTitle || clean(readable?.title) || hostOf(url), site);
  const facts: LinkFact[] = [];
  if (paragraphs.length) {
    facts.push({ label: "Reading time", value: `${Math.max(1, Math.round(words / WORDS_PER_MINUTE))} min` });
    facts.push({ label: "Words", value: String(words) });
  }
  if (language) facts.push({ label: "Language", value: language });
  if (modified && modified !== published) facts.push({ label: "Updated", value: modified });
  facts.push(...structured);

  const key = stripHash(url);
  const ctx: LinkContext = {
    url: key,
    kind: "page",
    key,
    site,
    title,
    author: author ?? (clean(readable?.byline).replace(/^by\s+/i, "") || undefined),
    publishedAt: published,
    thumbnail: image && /^https?:\/\//.test(image) ? image : undefined,
    facts,
    stats: [],
    description,
    tags: tags.length ? tags : undefined,
    body: markdown ? { type: "paragraphs", paragraphs, markdown: true } : { type: "paragraphs", paragraphs },
    note: paragraphs.length ? undefined : walled ? ACCESS : UNREADABLE,
    noteReason: paragraphs.length ? undefined : walled ? "access" : "unreadable",
    fetchedAt: now,
  };
  return { ctx, articleHtml: paragraphs.length ? (readable?.content ?? "") : "" };
}

/** Content types read as they are: a text or Markdown file is its own article. */
export const TEXT_TYPES = ["text/plain", "text/markdown", "text/x-markdown"];

/** True when a file of one of `TEXT_TYPES` is Markdown: by its type, or as plain text by its name. */
export function isMarkdownFile(type: string, url: string): boolean {
  return type !== "text/plain" || /\.(md|markdown|mdx)$/i.test(new URL(url).pathname);
}

/** Blank-line-separated blocks of a text file; a fenced code block stays in one piece. */
function textBlocks(text: string): string[] {
  const blocks: string[] = [];
  let lines: string[] = [];
  let fence: string | undefined;
  const flush = () => {
    const block = lines.join("\n").replace(/\s+$/, "");
    if (block.trim()) blocks.push(block);
    lines = [];
  };
  for (const line of text.split("\n")) {
    const mark = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark && !fence) fence = mark[0];
    else if (mark && fence === mark[0]) fence = undefined;
    if (!line.trim() && !fence) flush();
    else lines.push(line);
  }
  flush();
  return blocks;
}

/** A heading's text without Markdown's marks: a link as its text, no image, no emphasis or code marks, no HTML tags. */
function plainHeading(heading: string): string {
  // Code is set aside first and put back last: what stands in it is text as
  // written (`List<T>`, `snake_case`, `[x](y)`), not a tag or a mark to take out.
  const code: string[] = [];
  return heading
    .replace(/[\ue000\ue001]/g, "")
    .replace(
      /(?<!`)(`+)(?!`)(.*?[^`])\1(?!`)/g,
      (_, _marks, text: string) => `\ue000${code.push(text.trim()) - 1}\ue001`,
    )
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[((?:\\.|[^\]\\])*)\](?:\([^)]*\)|\[[^\]]*\])/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/(\*\*|__|~~)(.+?)\1/g, "$2")
    .replace(/(?<![\w*])([*_])(?=\S)(.+?)(?<=\S)\1(?![\w*])/g, "$2")
    .replace(/\\([\\`*_{}[\]()#+\-.!<>~|])/g, "$1")
    .replace(/\ue000(\d+)\ue001/g, (_, n: string) => code[Number(n)] ?? "");
}

/**
 * A Markdown file's title: its first heading, when that stands near the top (a
 * heading further down is a section's), as plain text. A file's name is made
 * from it, where `[fork](https://…)` would be read as written.
 */
export function markdownFileTitle(body: string): string | undefined {
  const heading = /^#{1,2} +(.+?)\s*#*$/m.exec(body.slice(0, 1_500))?.[1];
  return (heading && clean(plainHeading(heading))) || undefined;
}

/**
 * A text or Markdown file as a page: its own text is the article, and the
 * first heading (Markdown) or the file's name its title. Pure.
 */
export function readTextFile(text: string, url: string, markdown: boolean, now = Date.now()): PageArticle {
  const key = stripHash(url);
  // A file of bytes sent as text/plain isn't text.
  const body = text.includes("\u0000") ? "" : text.replace(/\r\n?/g, "\n").trim();
  const paragraphs = body ? textBlocks(body) : [];
  let name = "";
  try {
    name = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() ?? "");
  } catch {
    name = "";
  }
  // A title stands at the top: without a heading there, the file's name says more.
  const heading = markdown ? markdownFileTitle(body) : undefined;
  const words = body.split(/\s+/).filter(Boolean).length;
  const facts: LinkFact[] = paragraphs.length
    ? [
        { label: "Reading time", value: `${Math.max(1, Math.round(words / WORDS_PER_MINUTE))} min` },
        { label: "Words", value: String(words) },
        { label: "Format", value: markdown ? "Markdown file" : "Text file" },
      ]
    : [];
  const ctx: LinkContext = {
    url: key,
    kind: "page",
    key,
    site: hostOf(url),
    title: heading || name || hostOf(url),
    facts,
    stats: [],
    body: markdown ? { type: "paragraphs", paragraphs, markdown: true } : { type: "paragraphs", paragraphs },
    note: paragraphs.length ? undefined : UNREADABLE,
    noteReason: paragraphs.length ? undefined : "unreadable",
    fetchedAt: now,
  };
  return { ctx, articleHtml: "", markdown: paragraphs.length ? `${body}\n` : undefined };
}

/** `visitor`: read the page as this person (see `SafeFetchOptions.visitor`). */
type PageOptions = { signal?: AbortSignal; visitor?: AsVisitor };

/** Fetch and read a web page. The URL must already be validated and normalized. */
export async function loadPageLink(url: string, options: PageOptions): Promise<LinkContext> {
  return (await loadPageArticle(url, options)).ctx;
}

/** `loadPageLink`, keeping the article's HTML. */
export async function loadPageArticle(url: string, options: PageOptions): Promise<PageArticle> {
  let response;
  try {
    response = await safeFetch(url, {
      signal: options.signal,
      visitor: options.visitor,
      accept: ["text/html", "application/xhtml+xml"],
      acceptAlso: TEXT_TYPES,
      maxBytes: MAX_BYTES,
      timeoutMs: TIMEOUT_MS,
    });
  } catch (error) {
    // A login, a paywall or a legal block is the site's own decision: no archived copy is offered around it.
    if (error instanceof HttpError && error.status === 401) {
      throw new LinkLoadError(
        `${error.host} needs you to log in to read this page (HTTP 401). Open it in your browser.`,
      );
    }
    if (error instanceof HttpError && error.status === 402) {
      throw new LinkLoadError(`${error.host} asks for payment to read this page (HTTP 402). Open it in your browser.`);
    }
    if (error instanceof HttpError && error.status === 451) {
      throw new LinkLoadError(`${error.host} can't show this page where you are, for legal reasons (HTTP 451).`);
    }
    if (error instanceof HttpError && [403, 429].includes(error.status)) {
      throw new LinkLoadError(
        `${error.host} didn't let The Downloader read this page (HTTP ${error.status}). It may block apps — try the Internet Archive's copy, or open it in your browser.`,
        "archive",
      );
    }
    if (error instanceof HttpError && [404, 410].includes(error.status)) {
      throw new LinkLoadError(
        `This page is gone (HTTP ${error.status} from ${error.host}). The Internet Archive may have a saved copy.`,
        "archive",
      );
    }
    throw error;
  }
  const type = response.contentType.split(";")[0].trim().toLowerCase();
  if (TEXT_TYPES.includes(type)) {
    const markdown = isMarkdownFile(type, response.url);
    return readTextFile(decodeHtml(response.body, response.contentType), response.url, markdown);
  }
  return readArticle(decodeHtml(response.body, response.contentType), response.url);
}
