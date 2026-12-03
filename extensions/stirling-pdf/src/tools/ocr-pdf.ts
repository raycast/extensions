import type { Tool } from "@raycast/api";
import { cloudConfirmation, resolveFiles, runForAI } from "../lib/ai";
import { PDF_EXTENSIONS } from "../lib/finder";
import { ocr } from "../lib/tools";

type Input = {
  /** Absolute paths (or paths starting with `~`) of the PDF files. Use get-finder-selection first when the user means the files selected in Finder. */
  paths: string[];
  /** Tesseract language codes of the text in the document, e.g. `eng`, `fra`, `deu`, `spa`. Defaults to `fra` and `eng`. */
  languages?: string[];
  /** Set to true to redo the recognition on pages that already contain text. */
  allPages?: boolean;
};

export const confirmation: Tool.Confirmation<Input> = (input) =>
  cloudConfirmation(input.paths, PDF_EXTENSIONS, "run OCR");

/**
 * Makes scanned PDF files searchable with Stirling PDF: it adds a text layer recognized from the page images.
 * Results are new files, saved next to the originals or in the results folder chosen in the preferences.
 */
export default async function tool(input: Input) {
  const { files, problem } = await resolveFiles(input.paths, PDF_EXTENSIONS);
  if (problem) return { error: problem };
  const languages = input.languages?.length ? input.languages : ["fra", "eng"];
  const ocrType = input.allPages ? "force-ocr" : "skip-text";
  return runForAI(files.map((file) => ocr(file, { languages, ocrType, deskew: false, rotatePages: false })));
}
