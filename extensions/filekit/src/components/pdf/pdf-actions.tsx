import { Icon } from "@raycast/api";
import { runImageTool } from "../../lib/actions/convert-flows";
import { runProcessTask } from "../../lib/actions/process-flows";
import { DOCUMENT_TO_PDF_IN } from "../../lib/convert/pdf-document";
import { extensionOf } from "../../lib/filesystem/names";
import { mergePdfs } from "../../lib/pdf/kit";
import type { FileAction, SelectionInfo } from "../file-action-types";
import { ImagesToPdfForm, RecognizedTextView } from "./PdfForms";
import { isOcrImage, isPdf, PdfToolkit } from "./PdfToolkit";

const files = (i: SelectionInfo) => i.folders === 0;
const DOCS = new Set([...DOCUMENT_TO_PDF_IN, "md", "markdown", "mdown", "mkd"]);
const isDocument = (p: string) => DOCS.has(extensionOf(p.split("/").pop() ?? ""));

/** Document actions for File Actions and Home. */
export function pdfFileActions(): FileAction[] {
  return [
    {
      id: "pdf-toolkit",
      section: "Convert & Compress",
      title: "PDF Toolkit…",
      icon: Icon.Document,
      keywords: ["pdf", "merge", "split", "compress", "watermark", "password", "ocr"],
      applies: (i) => files(i) && i.paths.some(isPdf) && i.paths.every((p) => isPdf(p) || isOcrImage(p)),
      view: (p, prefs) => <PdfToolkit paths={p} prefs={prefs} />,
    },
    {
      id: "merge-pdfs",
      section: "Convert & Compress",
      title: "Merge PDFs",
      icon: Icon.Layers,
      keywords: ["pdf", "combine", "join"],
      applies: (i) => files(i) && i.paths.length >= 2 && i.paths.every(isPdf),
      run: async (p, prefs) => {
        await runProcessTask("Merge PDFs", prefs, (ctx) => mergePdfs(p, ctx));
      },
    },
    {
      id: "document-to-pdf",
      section: "Convert & Compress",
      title: "Convert to PDF",
      icon: Icon.Document,
      keywords: ["pdf", "word", "docx", "rtf", "markdown", "html", "print"],
      applies: (i) => files(i) && i.paths.every(isDocument),
      run: (p, prefs) => runImageTool(p, prefs, "doc:pdf"),
    },
    {
      id: "images-to-pdf",
      section: "Convert & Compress",
      title: "Images to PDF…",
      icon: Icon.Document,
      keywords: ["pdf", "combine", "scan"],
      applies: (i) => files(i) && i.paths.every(isOcrImage),
      view: (p, prefs) => <ImagesToPdfForm paths={p} prefs={prefs} />,
    },
    {
      id: "recognize-text",
      section: "Convert & Compress",
      title: "Recognize Text",
      icon: Icon.Eye,
      keywords: ["ocr", "scan", "text", "vision"],
      applies: (i) => files(i) && i.paths.every((p) => isOcrImage(p) || isPdf(p)),
      view: (p, prefs) => <RecognizedTextView paths={p} prefs={prefs} passwords={{}} />,
    },
  ];
}
