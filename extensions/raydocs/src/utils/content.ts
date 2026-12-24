import { fetchText } from "@/utils/fetch-text";
import { getLinks } from "@/utils/links";
import { resolveRelativePath, toDocsUrl, toPageName } from "@/utils/url";
import { logger } from "@chrismessina/raycast-logger";

const log = logger.child("[Convert]");

export async function getLinkMarkdown(url: string) {
  const source = await fetchText(url);
  let resText = replacePictures(source);
  resText = replaceRelativeImageLinks(resText, url);
  // HTML anchors first, so the relative links they contain are resolved too.
  resText = replaceHtmlAnchors(resText);
  resText = replaceRelativeMarkdownLinks(resText, url);
  resText = replaceDetailsSummary(resText);
  resText = replaceMarkedText(resText);
  resText = replaceHints(resText);
  resText = replaceTabs(resText);
  resText = replaceCodeTags(resText);
  resText = frontmatterToLead(resText);
  resText = replaceTableFromJSDocComponent(resText, toDocsUrl(url));
  resText = await addChildPages(resText, url);

  logConversion(url, source, resText);
  return resText;
}

/** Some section pages are only a title. The docs site lists the pages underneath, so do the same. */
async function addChildPages(content: string, url: string): Promise<string> {
  const isTitleOnly = /^\s*# .*\s*$/.test(content);
  if (!isTitleOnly || !url.endsWith("/README.md")) return content;

  const folder = url.slice(0, -"README.md".length);
  const children = (await getLinks()).filter(
    (link) => link.url.markdown.startsWith(folder) && link.url.markdown !== url,
  );
  return [content.trim(), "", ...children.map((link) => `- [${link.title}](${link.url.path})`)].join("\n");
}

/**
 * The icon table links image files, which Raycast already has as built-in icons. Naming those
 * instead draws them without 455 downloads, in the right color for light and dark mode.
 * For display only: copied Markdown keeps the image URLs, which work in other apps.
 */
export function withBuiltInIcons(markdown: string): string {
  return markdown.replaceAll(/!\[\]\([^)]*\/icon-([a-z0-9-]+-16)@light\.svg\)/g, "![]($1?raycast-width=20)");
}

const CODE_FENCE = /^\s*```/;

/**
 * Walks `content` line by line, applying `transform` only to lines outside a fenced code
 * block. Fence-delimiter lines and everything between them pass through unchanged.
 */
export function mapLinesOutsideCodeFences(content: string, transform: (line: string) => string): string {
  let inCodeFence = false;
  return content
    .split("\n")
    .map((line) => {
      if (CODE_FENCE.test(line)) {
        inCodeFence = !inCodeFence;
        return line;
      }
      if (inCodeFence) return line;
      return transform(line);
    })
    .join("\n");
}

/** Applies `transform` only to the parts of a (non-fenced) line outside inline `code spans`. */
function mapSegmentsOutsideInlineCode(line: string, transform: (segment: string) => string): string {
  return line
    .split(/(`[^`]*`)/)
    .map((segment) => (segment.startsWith("`") ? segment : transform(segment)))
    .join("");
}

/** Raycast ignores a `<source>` theme query, so only the fallback image is kept. */
function replacePictures(content: string): string {
  return mapLinesOutsideCodeFences(content, (line) =>
    line.replaceAll(/<picture>.*?<img src="([^"]+)"[^>]*><\/picture>/g, "![]($1)"),
  );
}

function replaceRelativeImageLinks(content: string, currentDocUrl: string): string {
  return mapLinesOutsideCodeFences(content, (line) =>
    mapSegmentsOutsideInlineCode(line, (segment) =>
      segment.replace(/!\[(.*?)\]\(((\.\.\/)*)([^)]+)\)/g, (match, altText, dots, _, path) => {
        if (path.startsWith("http")) return match;
        const fullPath = dots + path;
        return `![${altText}](${resolveRelativePath(fullPath, currentDocUrl)})`;
      }),
    ),
  );
}

function replaceRelativeMarkdownLinks(content: string, currentDocUrl: string): string {
  return mapLinesOutsideCodeFences(content, (line) =>
    line.replace(/(!)?\[(.*?)\]\(((\.\.\/)*)([^)]+)\)/g, (match, bang, altText, dots, _, path) => {
      // Skip images.
      if (bang) {
        return match;
      }

      if (path.startsWith("http")) return match;

      const fullPath = dots + path;
      const [page, anchor] = resolveRelativePath(fullPath, currentDocUrl).split("#");

      return `[${altText}](${toDocsUrl(page)}${anchor ? `#${anchor}` : ""})`;
    }),
  );
}

function replaceDetailsSummary(content: string): string {
  return content.replaceAll(/<details>\s*<summary>(.*?)<\/summary>/g, "\n---\n**$1**\n").replaceAll(/<\/details>/g, "");
}

function replaceHtmlAnchors(content: string): string {
  // Matches `href` in any attribute position (`<a title="…" href="…">`, `<a href="…" target="_blank">`, …).
  // An anchor whose body is an `<img>` (e.g. a "Store install" badge) is left as-is inside the
  // brackets — `[<img .../>](url)` — rather than converting it to a nested `![alt](src)` markdown
  // image, since nothing in this pipeline depends on that badge rendering as an image.
  return mapLinesOutsideCodeFences(content, (line) =>
    line.replaceAll(/<a\s[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/g, "[$2]($1)"),
  );
}

function replaceMarkedText(content: string): string {
  return content.replaceAll(/<mark style="color:red;">(.*?)<\/mark>/g, "$1");
}

function replaceHints(content: string): string {
  return content.replaceAll(/\{% hint .* %\}\s+/g, "> ").replaceAll("{% endhint %}", "");
}

/** Link text may hold one level of brackets, as in `[get(keys: string[])](#get)`. */
const LINK = /(\[(?:[^[\]]|\[[^\]]*\])*\]\([^)]+\))/;

/**
 * Markdown does not parse links inside inline code, so `<code>[A](a) | [B](b)</code>` cannot
 * become one code span: each link is kept outside and its text is styled instead.
 */
function replaceCodeTags(content: string): string {
  return mapLinesOutsideCodeFences(content, (line) =>
    line.replaceAll(/<code>(.*?)<\/code>/g, (_, body: string) =>
      body
        .split(LINK)
        .map((part) => {
          const link = part.match(/^\[(.*)\](\([^)]+\))$/);
          return link ? `[${toInlineCode(link[1])}]${link[2]}` : toInlineCode(part);
        })
        .join(""),
    ),
  );
}

/** Inline code shows entities literally, so they are decoded. Outer spaces stay outside the code. */
function toInlineCode(text: string): string {
  const code = text.trim();
  if (!code) return text;

  const decoded = code.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
  return text.replace(code, () => `\`${decoded}\``);
}

function replaceTabs(content: string): string {
  return content
    .replaceAll(/\{% tabs %\}\s+/g, "")
    .replaceAll(/\{% endtabs %\}\s+/g, "")
    .replaceAll(/{% tab title="([^"]+)" %}/g, "$1")
    .replaceAll(/\{% endtab %\}\s+/g, "");
}

/**
 * GitBook pages carry a single `description` key in their frontmatter, sometimes as a
 * folded block scalar. Render it as a lead-in quote and drop the rest.
 */
function frontmatterToLead(text: string): string {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return text;

  const body = text.slice(match[0].length).replace(/^\s+/, "");
  const lines = match[1].split(/\r?\n/);
  const start = lines.findIndex((line) => /^description:/.test(line));
  if (start === -1) return body;

  const first = lines[start].slice("description:".length).trim();
  let description = first;

  // Block scalar (`>`, `>-`, `|`, `|-`): the value lives on the indented lines below.
  if (/^[>|][-+]?$/.test(first)) {
    const continuation: string[] = [];
    for (const line of lines.slice(start + 1)) {
      if (!/^\s/.test(line)) break;
      continuation.push(line.trim());
    }
    description = continuation.join(first.startsWith("|") ? "\n" : " ");
  }

  description = description.replace(/^["']|["']$/g, "").trim();
  if (!description) return body;

  return `> ${description.replace(/\n/g, "\n> ")}\n\n${body}`;
}

/**
 * GitBook anchors a heading as its slugified text, appending `-1`, `-2`… for repeats.
 * The page title (h1) is not anchored, so it takes no slug.
 */
function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9 ._-]/g, "")
    .replace(/ /g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Props/interface tables are generated from the API's JSDoc at build time and have no
 * markdown representation. Link out to the heading that precedes each one rather than
 * dropping the reader at the top of the page.
 */
function replaceTableFromJSDocComponent(content: string, pageUrl: string): string {
  const counts = new Map<string, number>();
  let anchor: string | undefined;

  return mapLinesOutsideCodeFences(content, (line) => {
    const heading = line.match(/^#{2,6}\s+(.*)$/);
    if (heading) {
      const slug = slugifyHeading(heading[1].trim());
      const seen = counts.get(slug) ?? 0;
      counts.set(slug, seen + 1);
      anchor = seen ? `${slug}-${seen}` : slug;
      return line;
    }

    return line.replaceAll(/<\w*TableFromJSDoc\s+(?:component|name)="([^"]+)"\s*\/>/g, (_, name) => {
      return `*[\`${name}\` reference table \u2197](${anchor ? `${pageUrl}#${anchor}` : pageUrl})*`;
    });
  });
}

/** Source syntax that should be gone after conversion. A match means a page uses syntax that is not converted yet. */
const LEFTOVERS = {
  linkInsideCode: /`\[[^`\]]*\]\([^`)]*\)/g,
  relativeLink: /\]\(\.{1,2}\//g,
  gitbookTag: /\{% \w+/g,
  htmlTag: /<(?:picture|mark|code|details|a\s)/g,
};

function logConversion(url: string, source: string, result: string) {
  const page = toPageName(url);
  const prose: string[] = [];
  mapLinesOutsideCodeFences(result, (line) => {
    prose.push(line);
    return line;
  });
  const text = prose.join("\n");

  log.log(page, {
    charactersIn: source.length,
    charactersOut: result.length,
    links: text.match(/\]\(/g)?.length ?? 0,
    tables: text.match(/^\|[\s:|-]+\|$/gm)?.length ?? 0,
  });

  for (const [kind, pattern] of Object.entries(LEFTOVERS)) {
    const matches = text.match(pattern);
    if (matches) log.warn(`${page} still has unconverted ${kind}`, { count: matches.length, first: matches[0] });
  }
}
