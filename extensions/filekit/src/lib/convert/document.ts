import { readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { marked } from "marked";
import TurndownService from "turndown";
import { FileKitError } from "../errors";
import { splitName } from "../filesystem/names";
import { runFile } from "../shell/run";
import type { Conversion, Converter } from "./types";

const TEXTUTIL_IN = ["txt", "rtf", "html", "htm", "doc", "docx", "odt", "wordml", "webarchive"];
const TEXTUTIL_OUT: { ext: string; format: string; label: string }[] = [
  { ext: "docx", format: "docx", label: "Word (.docx)" },
  { ext: "rtf", format: "rtf", label: "Rich Text (.rtf)" },
  { ext: "odt", format: "odt", label: "OpenDocument (.odt)" },
  { ext: "html", format: "html", label: "HTML" },
  { ext: "txt", format: "txt", label: "Plain Text" },
];

export const IN_PROCESS_LIMIT = 50 * 1024 * 1024;

export async function readLimited(path: string): Promise<string> {
  if ((await stat(path)).size > IN_PROCESS_LIMIT) {
    throw new FileKitError("too-large", `${basename(path)} is larger than 50 MB`);
  }
  return readFile(path, "utf8");
}

const same = (a: string, b: string) => a === b || (a === "htm" && b === "html");

export const textutilConverter: Converter = {
  id: "textutil",
  name: "textutil (built in)",
  inputExtensions: TEXTUTIL_IN,
  outputExtensions: TEXTUTIL_OUT.map((o) => o.ext),
  isAvailable: (caps) => Boolean(caps.tools.textutil),
  conversions(ext) {
    if (!TEXTUTIL_IN.includes(ext)) {
      return [];
    }
    return TEXTUTIL_OUT.filter((o) => !same(ext, o.ext)).map((o) => ({
      id: `doc:${o.ext}`,
      label: o.label,
      group: "Document",
      outputExtension: o.ext,
      via: "textutil",
    }));
  },
  async convert(input, output, conversion, options, caps) {
    const target = TEXTUTIL_OUT.find((o) => `doc:${o.ext}` === conversion.id);
    if (!target) {
      throw new Error(`Unknown document conversion ${conversion.id}`);
    }
    await runFile(caps.tools.textutil as string, ["-convert", target.format, "-output", output, "--", input], {
      signal: options.signal,
      timeoutMs: 120_000,
    });
  },
};

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Renders Markdown into a complete, readable HTML document. */
export function markdownToHtmlDocument(markdown: string, fallbackTitle: string): string {
  const body = marked.parse(markdown, { async: false, gfm: true }) as string;
  const title = /^#\s+(.+)$/m.exec(markdown)?.[1]?.trim() || fallbackTitle;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
body { font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif; max-width: 46rem; margin: 2rem auto; padding: 0 1rem; color: #1d1d1f; }
pre, code { font-family: ui-monospace, Menlo, monospace; font-size: 0.9em; }
pre { background: #f5f5f7; padding: 0.75rem 1rem; border-radius: 8px; overflow-x: auto; }
table { border-collapse: collapse; } th, td { border: 1px solid #d2d2d7; padding: 0.3rem 0.6rem; }
blockquote { border-left: 3px solid #d2d2d7; margin-left: 0; padding-left: 1rem; color: #515154; }
img { max-width: 100%; }
@media (prefers-color-scheme: dark) { body { background: #1d1d1f; color: #f5f5f7; } pre { background: #2c2c2e; } }
</style>
</head>
<body>
${body}</body>
</html>
`;
}

export function htmlToMarkdown(html: string): string {
  const service = new TurndownService({
    headingStyle: "atx",
    codeBlockStyle: "fenced",
    bulletListMarker: "-",
    emDelimiter: "*",
  });
  service.remove(["script", "style", "head"]);
  // Trailing single spaces are noise; two spaces (a Markdown line break) are kept.
  return `${service
    .turndown(html)
    .replace(/(?<! ) +$/gm, "")
    .trim()}\n`;
}

const MD_IN = ["md", "markdown", "mdown", "mkd"];
const RICH_TO_MD = ["html", "htm", "docx", "doc", "rtf", "odt", "webarchive"];

export const markdownConverter: Converter = {
  id: "markdown",
  name: "Markdown",
  inputExtensions: [...MD_IN, ...RICH_TO_MD],
  outputExtensions: ["html", "docx", "rtf", "md"],
  isAvailable: () => true,
  conversions(ext, caps) {
    if (MD_IN.includes(ext)) {
      const list: Conversion[] = [
        { id: "doc:html", label: "HTML", group: "Document", outputExtension: "html", via: "marked" },
      ];
      if (caps.tools.textutil) {
        list.push(
          {
            id: "doc:docx",
            label: "Word (.docx)",
            group: "Document",
            outputExtension: "docx",
            via: "marked + textutil",
          },
          {
            id: "doc:rtf",
            label: "Rich Text (.rtf)",
            group: "Document",
            outputExtension: "rtf",
            via: "marked + textutil",
          },
        );
      }
      return list;
    }
    if (ext === "html" || ext === "htm" || (RICH_TO_MD.includes(ext) && caps.tools.textutil)) {
      return [
        {
          id: "doc:md",
          label: "Markdown",
          group: "Document",
          outputExtension: "md",
          via: ext.startsWith("htm") ? "turndown" : "textutil + turndown",
        },
      ];
    }
    return [];
  },
  async convert(input, output, conversion, options, caps) {
    const ext = splitName(basename(input)).ext.slice(1).toLowerCase();
    if (conversion.id === "doc:md") {
      let html: string;
      if (ext === "html" || ext === "htm") {
        html = await readLimited(input);
      } else {
        html = (
          await runFile(caps.tools.textutil as string, ["-convert", "html", "-stdout", "--", input], {
            signal: options.signal,
            timeoutMs: 120_000,
            maxBuffer: IN_PROCESS_LIMIT,
          })
        ).stdout;
      }
      await writeFile(output, htmlToMarkdown(html), { flag: "wx" });
      return;
    }
    const html = markdownToHtmlDocument(await readLimited(input), splitName(basename(input)).base);
    if (conversion.id === "doc:html") {
      await writeFile(output, html, { flag: "wx" });
      return;
    }
    const format = conversion.id === "doc:docx" ? "docx" : "rtf";
    const htmlTemp = `${output}.source.html`;
    await writeFile(htmlTemp, html, { flag: "wx" });
    try {
      await runFile(caps.tools.textutil as string, ["-convert", format, "-output", output, "--", htmlTemp], {
        signal: options.signal,
        timeoutMs: 120_000,
      });
    } finally {
      await rm(htmlTemp, { force: true });
    }
  },
};
