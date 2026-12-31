// Markdown that is already written — a saved note, a page's blocks, a README
// read from the web — and the two things done to it afterwards: rewriting its
// links without touching its code samples, and pointing a file's relative
// links back at where it came from. Pure, so it can be tested without Raycast.

/** A line that opens or closes a fenced code block, also inside a quote or a list item. */
const FENCE = /^(?:[ \t>]|[-*+][ \t]|\d+[.)][ \t])*(`{3,}|~{3,})([^\n]*)$/;

/** Takes the place of a character of code in `maskCode`: not a bracket, a backslash or a space, so no link is read out of it. */
const MASK = "\ufffc";

/** Where the backtick run that closes an inline code span opened by `length` backticks is, or -1. A span ends with its paragraph. */
function closingRun(text: string, from: number, end: number, length: number): number {
  for (let i = from; i < end;) {
    if (text[i] === "\n" && /^[ \t]*(?:\n|$)/.test(text.slice(i + 1, i + 200))) return -1;
    if (text[i] !== "`") {
      i++;
      continue;
    }
    let run = 1;
    while (text[i + run] === "`") run++;
    if (run === length) return i;
    i += run;
  }
  return -1;
}

/**
 * The parts of `markdown` that are code, as `[start, end)` pairs in order:
 * fenced blocks (their fence lines included; one left open runs to the end)
 * and inline spans. What Markdown reads as code is never a link, whatever it
 * looks like.
 */
export function codeRanges(markdown: string): [number, number][] {
  if (!/`|~~~/.test(markdown)) return [];
  const ranges: [number, number][] = [];
  const prose: [number, number][] = [];
  let open: { mark: string; length: number; start: number } | undefined;
  let proseStart = 0;
  let offset = 0;
  for (const line of markdown.split("\n")) {
    const end = offset + line.length;
    const fence = FENCE.exec(line);
    if (fence && !open) {
      // A backtick fence's label can't hold a backtick: that line is inline code.
      if (!(fence[1][0] === "`" && fence[2].includes("`"))) {
        open = { mark: fence[1][0], length: fence[1].length, start: offset };
        if (offset > proseStart) prose.push([proseStart, offset]);
      }
    } else if (fence && open && fence[1][0] === open.mark && fence[1].length >= open.length && !fence[2].trim()) {
      ranges.push([open.start, end]);
      open = undefined;
      proseStart = Math.min(end + 1, markdown.length);
    }
    offset = end + 1;
  }
  if (open) ranges.push([open.start, markdown.length]);
  else if (proseStart < markdown.length) prose.push([proseStart, markdown.length]);

  for (const [start, end] of prose) {
    for (let i = start; i < end;) {
      if (markdown[i] === "\\") {
        // An escaped backtick is a character of the text.
        i += 2;
        continue;
      }
      if (markdown[i] !== "`") {
        i++;
        continue;
      }
      let run = 1;
      while (markdown[i + run] === "`") run++;
      const close = closingRun(markdown, i + run, end, run);
      if (close === -1) {
        i += run;
        continue;
      }
      ranges.push([i, close + run]);
      i = close + run;
    }
  }
  return ranges.sort((a, b) => a[0] - b[0]);
}

/** `markdown` with every character of its code blanked out, at the same length and with the same lines. */
export function maskCode(markdown: string): string {
  const ranges = codeRanges(markdown);
  if (ranges.length === 0) return markdown;
  let out = "";
  let last = 0;
  for (const [start, end] of ranges) {
    out += markdown.slice(last, start) + markdown.slice(start, end).replace(/[^\n]/g, MASK);
    last = end;
  }
  return out + markdown.slice(last);
}

/**
 * `String.replace` for Markdown that leaves code as it is written: `pattern`
 * is matched against the text with its code blanked out, so a link shown in a
 * code sample is never found, while a real link whose text holds inline code
 * still is. `write` gets the match and its groups as they stand in `markdown`
 * (a group that didn't take part is an empty string).
 */
export function replaceOutsideCode(
  markdown: string,
  pattern: RegExp,
  write: (whole: string, ...groups: string[]) => string,
): string {
  const masked = maskCode(markdown);
  const finder = new RegExp(pattern.source, [...new Set(`${pattern.flags}dg`)].join(""));
  let out = "";
  let last = 0;
  for (const match of masked.matchAll(finder)) {
    const start = match.index;
    const end = start + match[0].length;
    // A group's span is missing when the group took no part in the match.
    const spans: ([number, number] | undefined)[] = Array.from(match.indices ?? []);
    const groups = spans.slice(1).map((span) => (span ? markdown.slice(span[0], span[1]) : ""));
    out += markdown.slice(last, start) + write(markdown.slice(start, end), ...groups);
    last = end;
  }
  return out + markdown.slice(last);
}

/** A link's address: in `<…>`, or bare (with brackets in pairs, as Markdown allows) and `least` characters or more to start with. */
const destination = (least: "*" | "+") => `<[^<>\\n]*>|[^\\s()<>]${least}(?:\\([^\\s()<>]*\\)[^\\s()<>]*)*`;
/** A link's title after its address, with the space around it. */
const TITLE = "(?:[ \\t]+(?:\"[^\"\\n]*\"|'[^'\\n]*'))?[ \\t]*";

/** Where an inline link or image points, `](address "title")`, with the image's `![description` before it when it is one. */
const INLINE_TARGET = new RegExp(`(!\\[(?:\\\\.|[^\\]\\\\])*)?\\]\\([ \\t]*(${destination("*")})(${TITLE})\\)`, "g");
/** A link kept apart from the text, `[label]: address "title"` (not a footnote, `[^1]: …`). */
const DEFINITION = new RegExp(
  `^( {0,3}\\[(?!\\^)((?:\\\\.|[^\\]\\\\])+)\\]:[ \\t]*)(${destination("+")})(${TITLE})$`,
  "gm",
);
/** An image that names its address by a label: `![description][label]`, `![label][]`, `![label]`. */
const LABELLED_IMAGE = /!\[((?:\\.|[^\]\\])*)\](?:\[((?:\\.|[^\]\\])*)\])?(?!\()/g;
/** The address an HTML image or link carries, as READMEs write them: `<img src="…">`, `<a href="…">`. */
const HTML_TARGET = /(<(?:img\b[^>]*?\ssrc|a\b[^>]*?\shref)\s*=\s*)(["'])([^"'<>]*)\2/gi;

/** A label as Markdown compares them: without regard to case or the space inside. */
const labelKey = (label: string) => label.replace(/\s+/g, " ").trim().toLowerCase();

/** How an address stands once resolved: on the web (`href`, safe inside `(...)`), and whether the file wrote it relative. */
type Resolved = { href: string; relative: boolean };

/**
 * `address` as a web address, read from where the file is. Undefined for what
 * isn't one to resolve: a place in the file itself (`#usage`), and other kinds
 * of link (`mailto:`, `data:`, `obsidian:`).
 */
function resolve(address: string, base: string): Resolved | undefined {
  const value = address.trim();
  if (!value || value.startsWith("#")) return undefined;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value)?.[1]?.toLowerCase();
  if (scheme && scheme !== "http" && scheme !== "https") return undefined;
  try {
    const url = new URL(value, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    return { href: url.href.replace(/\(/g, "%28").replace(/\)/g, "%29"), relative: !scheme };
  } catch {
    return undefined;
  }
}

/** One place where a Markdown text says where a link or an image leads. */
export type LinkTarget = {
  /** The address as written, without the `<…>` Markdown allows around it. */
  address: string;
  /** An image's address: `![…](…)`, or a definition an image names by its label. */
  image: boolean;
  /** It stands in raw HTML (`<img src>`, `<a href>`), not in Markdown's own syntax. */
  html: boolean;
};

/** An address without the `<…>` around it. */
const bare = (address: string) => (address.startsWith("<") && address.endsWith(">") ? address.slice(1, -1) : address);

/**
 * `markdown` with the addresses of its links and images rewritten: inline ones
 * (`[text](address "title")`), definitions (`[label]: address`) and the HTML
 * tags READMEs use. `write` returns what an address becomes — text that is safe
 * inside Markdown's `(...)` — or undefined to leave it as written. Titles,
 * link texts and everything inside code stay as they are.
 */
export function rewriteLinkTargets(markdown: string, write: (target: LinkTarget) => string | undefined): string {
  const imageLabels = new Set(
    Array.from(maskCode(markdown).matchAll(LABELLED_IMAGE), (match) => labelKey(match[2] || match[1])),
  );
  let out = replaceOutsideCode(markdown, INLINE_TARGET, (whole, picture, address, title) => {
    const written = write({ address: bare(address), image: !!picture, html: false });
    return written === undefined ? whole : `${picture}](${written}${title})`;
  });
  out = replaceOutsideCode(out, DEFINITION, (whole, start, label, address, title) => {
    const written = write({ address: bare(address), image: imageLabels.has(labelKey(label)), html: false });
    return written === undefined ? whole : `${start}${written}${title}`;
  });
  return replaceOutsideCode(out, HTML_TARGET, (whole, start, quote, address) => {
    const written = write({ address, image: /^<img/i.test(start), html: true });
    return written === undefined ? whole : `${start}${quote}${written}${quote}`;
  });
}

/**
 * A Markdown file's text for saving away from where it was: its relative links
 * and images (`docs/setup.md`, `../logo.png`) become full addresses under
 * `baseUrl`, the file's own, or they would point beside the saved copy at
 * files that aren't there. `image`, when given, is called with each Markdown
 * image's address and returns what is written in its place — a saved copy's
 * path. Code samples, links that are already full addresses and links to a
 * place in the file itself stay as written.
 *
 * An HTML `<img>` gets its full address but is not handed to `image`: notes
 * apps (Obsidian) don't read a relative path in raw HTML, so a copy beside the
 * note wouldn't show there.
 */
export function resolveMarkdownLinks(markdown: string, baseUrl: string, image?: (url: string) => string): string {
  return rewriteLinkTargets(markdown, (target) => {
    const resolved = resolve(target.address, baseUrl);
    if (!resolved) return undefined;
    if (target.image && !target.html && image) return image(resolved.href);
    return resolved.relative ? resolved.href : undefined;
  });
}

/**
 * The web addresses a Markdown text links to, in its order and in full
 * (relative ones read from `baseUrl`): what its links lead to, not the images
 * it shows.
 */
export function markdownLinks(markdown: string, baseUrl: string): string[] {
  const found: string[] = [];
  rewriteLinkTargets(markdown, (target) => {
    const resolved = target.image ? undefined : resolve(target.address, baseUrl);
    if (resolved) found.push(resolved.href);
    return undefined;
  });
  return found;
}
