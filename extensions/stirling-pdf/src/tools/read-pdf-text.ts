import type { Tool } from "@raycast/api";
import { cloudConfirmation, readResultText, resolveFiles } from "../lib/ai";
import { PDF_EXTENSIONS } from "../lib/finder";
import { pdfToMarkdown } from "../lib/tools";

type Input = {
  /** Absolute path (or path starting with `~`) of the PDF file. Leave empty to use the PDF selected in Finder. */
  path?: string;
};

export const confirmation: Tool.Confirmation<Input> = (input) =>
  cloudConfirmation(input.path ? [input.path] : undefined, PDF_EXTENSIONS, "read its text");

/**
 * Returns the text of a PDF as Markdown, read by Stirling PDF, to answer questions about it or summarize it.
 * Nothing is saved. A scanned PDF has no text: run ocr-pdf on it first, then read the OCR result.
 */
export default async function tool(input: Input) {
  const { files, problem } = await resolveFiles(input.path ? [input.path] : undefined, PDF_EXTENSIONS);
  if (problem) return { error: problem };
  if (files.length !== 1) return { error: "Read one PDF at a time." };
  return readResultText(pdfToMarkdown(files[0]));
}
