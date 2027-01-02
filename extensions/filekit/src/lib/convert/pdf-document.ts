import { rm, writeFile } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { extensionOf, splitName } from "../filesystem/names";
import { tempPathIn } from "../filesystem/transfer";
import { runJxa } from "../native/jxa";
import { markdownToHtmlDocument, readLimited } from "./document";
import type { Converter } from "./types";

/** Formats macOS reads as rich text and can lay out into pages. */
export const DOCUMENT_TO_PDF_IN = ["txt", "text", "rtf", "html", "htm", "doc", "docx", "odt", "wordml", "webarchive"];
const MARKDOWN = ["md", "markdown", "mdown", "mkd"];

/** AppKit's document type for each format (NSAttributedString.DocumentType raw values). */
export const DOCUMENT_TYPES: Record<string, string> = {
  txt: "NSPlainText",
  text: "NSPlainText",
  rtf: "NSRTF",
  html: "NSHTML",
  htm: "NSHTML",
  doc: "NSDocFormat",
  docx: "NSOfficeOpenXML",
  odt: "NSOpenDocument",
  wordml: "NSWordML",
  webarchive: "NSWebArchive",
};

/**
 * {input, output} → a paginated PDF with selectable text. The document is read the way TextEdit reads
 * it and printed to PDF on the user's default paper size, with 0.75 in margins.
 */
export const DOCUMENT_TO_PDF = `ObjC.import("AppKit");
function main(input) {
  const err = $();
  // The format comes from the extension, so a damaged file fails instead of being read as plain text.
  const options = { Timeout: 20, DocumentType: input.type };
  if (input.type === "NSPlainText") options.CharacterEncoding = 4;
  const attr = $.NSAttributedString.alloc.initWithURLOptionsDocumentAttributesError(
    fileURL(input.input), $(options), null, err);
  if (!attr || attr.isNil()) fail("not-supported", "This document couldn't be read");
  if (Number(attr.length) === 0) fail("not-supported", "This document is empty");
  const info = $.NSPrintInfo.sharedPrintInfo.copy;
  const margin = 54;
  info.topMargin = margin; info.bottomMargin = margin; info.leftMargin = margin; info.rightMargin = margin;
  info.horizontalPagination = $.NSFitPagination;
  info.verticalPagination = $.NSAutoPagination;
  info.verticallyCentered = false;
  info.horizontallyCentered = false;
  info.jobDisposition = $.NSPrintSaveJob;
  info.dictionary.setObjectForKey(fileURL(input.output), $.NSPrintJobSavingURL);
  const width = Number(info.paperSize.width) - margin * 2;
  const view = $.NSTextView.alloc.initWithFrame($.NSMakeRect(0, 0, width, 100));
  view.textStorage.setAttributedString(attr);
  view.horizontallyResizable = false;
  view.verticallyResizable = true;
  view.layoutManager.ensureLayoutForTextContainer(view.textContainer);
  view.sizeToFit;
  const op = $.NSPrintOperation.printOperationWithViewPrintInfo(view, info);
  op.showsPrintPanel = false;
  op.showsProgressPanel = false;
  if (!op.runOperation) fail("command-failed", "macOS couldn't make the PDF");
  return true;
}`;

/**
 * Removes what would make macOS fetch from the network while reading HTML: scripts, stylesheets and
 * remote images or frames. Links stay as text links.
 */
export function offlineHtml(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<(link|iframe|object|embed)\b[^>]*>/gi, "")
    .replace(/\s(src|srcset|poster|background)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (m, _attr, value: string) =>
      /^["']?\s*(https?:|\/\/|ftp:)/i.test(value) ? "" : m,
    )
    .replace(/url\(\s*["']?(https?:|\/\/)[^)]*\)/gi, "none");
}

export const documentPdfConverter: Converter = {
  id: "document-pdf",
  name: "macOS (built in)",
  inputExtensions: [...DOCUMENT_TO_PDF_IN, ...MARKDOWN],
  outputExtensions: ["pdf"],
  isAvailable: (caps) => Boolean(caps.tools.osascript),
  conversions(ext) {
    if (!DOCUMENT_TO_PDF_IN.includes(ext) && !MARKDOWN.includes(ext)) return [];
    return [{ id: "doc:pdf", label: "PDF", group: "Document", outputExtension: "pdf", via: "macOS" }];
  },
  async convert(input, output, _conversion, options) {
    const ext = extensionOf(basename(input));
    const html = ext === "html" || ext === "htm";
    let source = input;
    let type = DOCUMENT_TYPES[ext] ?? "NSPlainText";
    let temp: string | undefined;
    if (html || MARKDOWN.includes(ext)) {
      const text = await readLimited(input);
      const page = html ? text : markdownToHtmlDocument(text, splitName(basename(input)).base);
      // Next to the input, so relative image paths still resolve.
      temp = tempPathIn(dirname(input), ".html");
      await writeFile(temp, offlineHtml(page), { flag: "wx" });
      source = temp;
      type = "NSHTML";
    }
    try {
      await runJxa(
        DOCUMENT_TO_PDF,
        { input: source, output, type },
        { signal: options.signal, timeoutMs: 5 * 60 * 1000 },
      );
    } finally {
      if (temp) await rm(temp, { force: true });
    }
  },
};
