import { Marked } from "marked";
import { createHash } from "node:crypto";
import sanitizeHtml from "sanitize-html";

export type RenderOptions = {
  /** Turn single line breaks into <br>, like GitHub comments. */
  githubLineBreaks?: boolean;
  /** Remove scripts and unsafe attributes from the generated HTML. */
  sanitize?: boolean;
};

// Two dedicated instances so the options never leak through marked's global defaults.
const commonmarkParser = new Marked({ gfm: true, breaks: false });
const githubParser = new Marked({ gfm: true, breaks: true });

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [...sanitizeHtml.defaults.allowedTags, "img", "input", "del", "ins", "sup", "sub"],
  allowedAttributes: {
    ...sanitizeHtml.defaults.allowedAttributes,
    img: ["src", "alt", "title", "width", "height"],
    input: ["type", "checked", "disabled"],
    code: ["class"],
    th: ["align"],
    td: ["align"],
    ol: ["start"],
  },
  // Local images and links of a previewed file are turned into file:// URLs.
  allowedSchemes: [...sanitizeHtml.defaults.allowedSchemes, "file"],
};

export function markdownToHtml(markdown: string, options: RenderOptions = {}): string {
  const parser = options.githubLineBreaks ? githubParser : commonmarkParser;
  const html = parser.parse(markdown, { async: false });
  return options.sanitize ? sanitizeHtml(html, SANITIZE_OPTIONS) : html;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const MAX_TITLE_LENGTH = 60;

/** The first heading, or else the first non-empty line, stripped of Markdown markers. */
export function titleFromMarkdown(markdown: string): string {
  const lines = markdown.split("\n").map((line) => line.trim());
  const heading = lines.find((line) => /^#{1,6}\s+\S/.test(line));
  const source = heading ?? lines.find((line) => line.length > 0) ?? "";
  const title = source
    .replace(/^#{1,6}\s+/, "")
    .replace(/^([-*+>]|\d+[.)])\s+/, "")
    .replace(/[*_`~]/g, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .trim();
  if (!title) return "Untitled";
  return title.length > MAX_TITLE_LENGTH ? `${title.slice(0, MAX_TITLE_LENGTH - 1).trimEnd()}…` : title;
}

const DOCUMENT_STYLE = `
:root{color-scheme:light dark;--bg:#fff;--fg:#1f2328;--muted:#59636e;--border:#d1d9e0;--code:#f6f8fa;--link:#0969da}
@media (prefers-color-scheme:dark){:root{--bg:#0d1117;--fg:#f0f6fc;--muted:#9198a1;--border:#3d444d;--code:#151b23;--link:#4493f8}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif}
main{max-width:860px;margin:0 auto;padding:40px 24px 64px}
h1,h2{border-bottom:1px solid var(--border);padding-bottom:.3em}
h1,h2,h3,h4,h5,h6{line-height:1.25;margin:1.5em 0 .6em}
a{color:var(--link)}
img{max-width:100%}
code,pre{font:85% ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--code);border-radius:6px}
code{padding:.2em .4em}
pre{padding:16px;overflow:auto}
pre code{padding:0;background:none;font-size:100%}
blockquote{margin:0 0 1em;padding:0 1em;color:var(--muted);border-left:.25em solid var(--border)}
table{border-collapse:collapse;display:block;overflow:auto}
th,td{border:1px solid var(--border);padding:6px 13px}
hr{border:0;border-top:1px solid var(--border);margin:24px 0}
li>input[type=checkbox]{margin-right:.4em}
`;

/** A complete, styled HTML page around rendered Markdown, for the browser or a file. */
export function htmlDocument(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${DOCUMENT_STYLE}</style>
</head>
<body>
<main>
${bodyHtml}
</main>
</body>
</html>
`;
}

/** A file-system-safe name derived from a title. */
export function slugify(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return slug || "document";
}

/** A file name per document: the title for readability, plus a content hash so two "Notes" never overwrite each other. */
export function exportFileName(title: string, markdown: string): string {
  const hash = createHash("sha256").update(markdown).digest("hex").slice(0, 8);
  return `${slugify(title)}-${hash}.html`;
}
