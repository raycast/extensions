import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { probeCapabilities } from "../../src/lib/convert/capabilities";
import {
  DOCUMENT_TYPES,
  documentPdfConverter,
  DOCUMENT_TO_PDF_IN,
  offlineHtml,
} from "../../src/lib/convert/pdf-document";
import { conversionsFor, convertFile } from "../../src/lib/convert/registry";
import type { Capabilities } from "../../src/lib/convert/types";
import { pdfInfo, pdfText } from "../../src/lib/pdf/kit";
import { runFile } from "../../src/lib/shell/run";
import { searchPaths } from "../../src/lib/shell/which";
import { WORKFLOW_CONVERSIONS } from "../../src/lib/workflows/catalog";
import { handlers, tempDir } from "../helpers";

let caps: Capabilities;
beforeAll(async () => {
  caps = await probeCapabilities(searchPaths());
});

const created = (r: { status: string; path?: string }) => {
  if (r.status !== "created") throw new Error(`expected a created file, got ${r.status}`);
  return r.path as string;
};
const toPdf = (path: string) => convertFile(path, "doc:pdf", { quality: 80 }, caps, handlers().handlers).then(created);
const pages = async (pdf: string) => (await pdfInfo([pdf]))[0].pages;
const text = async (pdf: string) => (await pdfText(pdf)).join("\n");

const LONG = `<html><body><h1>Quarterly Plan</h1>${Array.from(
  { length: 120 },
  (_, i) => `<p>Paragraph ${i} lorem ipsum dolor sit amet.</p>`,
).join("")}<p>The End</p></body></html>`;

describe("Document → PDF", () => {
  it("is offered for documents, Markdown and text, and not for other files", () => {
    for (const ext of [...DOCUMENT_TO_PDF_IN, "md", "markdown"]) {
      expect(conversionsFor(ext, caps).get("doc:pdf")?.converter.id, ext).toBe("document-pdf");
    }
    for (const ext of ["pdf", "png", "csv", "json", "mp4", "zip"]) {
      expect(conversionsFor(ext, caps).has("doc:pdf"), ext).toBe(false);
    }
    expect(documentPdfConverter.conversions("docx", caps)).toEqual([
      { id: "doc:pdf", label: "PDF", group: "Document", outputExtension: "pdf", via: "macOS" },
    ]);
    expect(WORKFLOW_CONVERSIONS.map((c) => c.id)).toContain("doc:pdf");
    expect(Object.keys(DOCUMENT_TYPES).sort()).toEqual([...DOCUMENT_TO_PDF_IN].sort());
  });

  it(
    "turns Word, RTF, OpenDocument, Word 97, web archives and HTML into paginated PDFs with real text",
    {
      timeout: 120_000,
    },
    async () => {
      const dir = await tempDir();
      const html = join(dir, "plan.html");
      await writeFile(html, LONG);
      const sources = [html];
      for (const format of ["docx", "rtf", "odt", "doc", "webarchive"]) {
        const out = join(dir, `plan-${format}.${format}`);
        await runFile("/usr/bin/textutil", ["-convert", format, "-output", out, "--", html]);
        sources.push(out);
      }
      for (const src of sources) {
        const pdf = await toPdf(src);
        expect(pdf.endsWith(".pdf")).toBe(true);
        expect(await pages(pdf), src).toBeGreaterThanOrEqual(3);
        const t = await text(pdf);
        expect(t).toContain("Quarterly Plan");
        expect(t).toContain("Paragraph 119");
        expect(t).toContain("The End");
      }
      // Only the sources and their PDFs: no temp files left behind.
      const names = await readdir(dir);
      expect(names.filter((n) => n.startsWith("."))).toEqual([]);
      expect(names.filter((n) => n.endsWith(".pdf"))).toHaveLength(sources.length);
    },
  );

  it("renders Markdown headings, lists and code, and plain text", { timeout: 60_000 }, async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "notes.md"), "# Notes\n\n- first item\n- second item\n\n```\ncode block\n```\n");
    await writeFile(join(dir, "readme.txt"), "Plain text\nsecond line\n");
    const md = await toPdf(join(dir, "notes.md"));
    expect(md).toBe(join(dir, "notes.pdf"));
    expect(await text(md)).toMatch(/Notes[\s\S]*first item[\s\S]*second item[\s\S]*code block/);
    expect(await text(await toPdf(join(dir, "readme.txt")))).toMatch(/Plain text\s+second line/);
    expect((await readdir(dir)).sort()).toEqual(["notes.md", "notes.pdf", "readme.pdf", "readme.txt"]);
  });

  it("never overwrites an existing PDF", { timeout: 60_000 }, async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "hello");
    await writeFile(join(dir, "a.pdf"), "mine");
    expect(await toPdf(join(dir, "a.txt"))).toBe(join(dir, "a 2.pdf"));
    expect(await readFile(join(dir, "a.pdf"), "utf8")).toBe("mine");
  });

  it("explains empty or unreadable documents and cleans up", { timeout: 60_000 }, async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "empty.txt"), "");
    await expect(toPdf(join(dir, "empty.txt"))).rejects.toThrow(/empty/);
    await writeFile(join(dir, "broken.docx"), "not a zip");
    await expect(toPdf(join(dir, "broken.docx"))).rejects.toThrow(/couldn't be read|empty/);
    await writeFile(join(dir, "page.md"), "");
    await expect(toPdf(join(dir, "page.md"))).rejects.toThrow();
    expect((await readdir(dir)).sort()).toEqual(["broken.docx", "empty.txt", "page.md"]);
  });

  it("can be cancelled", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "x.html"), LONG);
    const controller = new AbortController();
    controller.abort();
    await expect(
      convertFile(
        join(dir, "x.html"),
        "doc:pdf",
        { quality: 80, signal: controller.signal },
        caps,
        handlers().handlers,
      ),
    ).rejects.toThrow();
    expect(await readdir(dir)).toEqual(["x.html"]);
  });
});

describe("offline HTML", () => {
  it("drops scripts, stylesheets and remote resources, and keeps local images and links", () => {
    const html = [
      '<script src="https://x.test/a.js"></script><script>alert(1)</script>',
      '<link rel="stylesheet" href="https://x.test/s.css">',
      '<img src="https://x.test/track.png" alt="t"><img src=//x.test/b.png><img src="pics/local.png">',
      "<img srcset='https://x.test/2x.png 2x'>",
      '<iframe src="https://x.test"></iframe><object data="x"></object><embed src="y">',
      '<div style="background: url(https://x.test/bg.png)">Hi</div>',
      '<a href="https://example.com">a link</a>',
    ].join("");
    const out = offlineHtml(html);
    expect(out).not.toMatch(/x\.test/);
    expect(out).not.toMatch(/<script|<link|<iframe|<embed/i);
    expect(out).toContain('src="pics/local.png"');
    expect(out).toContain('<a href="https://example.com">a link</a>');
    expect(out).toContain("background: none");
  });
});
