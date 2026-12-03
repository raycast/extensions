import type { Tool } from "@raycast/api";
import { cloudConfirmation, resolveFiles, runForAI } from "../lib/ai";
import { PDF_EXTENSIONS } from "../lib/finder";
import { pdfToImages, pdfToMarkdown, pdfToPdfa, pdfToText, pdfToWord, type ToolRequest } from "../lib/tools";

const FORMATS = ["docx", "odt", "rtf", "txt", "md", "pdfa", "png", "jpg"] as const;

type Input = {
  /** Absolute paths (or paths starting with `~`) of the PDF files. Use get-finder-selection first when the user means the files selected in Finder. */
  paths: string[];
  /** Target format: docx, odt, rtf, txt, md, pdfa, png or jpg. Images come as a ZIP with one image per page. */
  format: string;
};

function request(file: string, format: string): ToolRequest {
  switch (format) {
    case "docx":
    case "odt":
      return pdfToWord(file, format);
    case "rtf":
    case "txt":
      return pdfToText(file, format);
    case "md":
      return pdfToMarkdown(file);
    case "pdfa":
      return pdfToPdfa(file, "pdfa-2b");
    default:
      return pdfToImages(file, {
        imageFormat: format,
        singleOrMultiple: "multiple",
        colorType: "color",
        dpi: 150,
        pageNumbers: "all",
      });
  }
}

export const confirmation: Tool.Confirmation<Input> = (input) =>
  cloudConfirmation(input.paths, PDF_EXTENSIONS, `convert to ${input.format}`);

/** Converts PDF files to another format with Stirling PDF. Results are new files, saved next to the originals or in the results folder chosen in the preferences. */
export default async function tool(input: Input) {
  const format = input.format.toLowerCase().replace(/^\./, "").replace("jpeg", "jpg").replace("word", "docx");
  if (!FORMATS.includes(format as (typeof FORMATS)[number])) {
    return { error: `Unsupported format "${input.format}". Use one of: ${FORMATS.join(", ")}.` };
  }
  const { files, problem } = await resolveFiles(input.paths, PDF_EXTENSIONS);
  if (problem) return { error: problem };
  return runForAI(files.map((file) => request(file, format)));
}
