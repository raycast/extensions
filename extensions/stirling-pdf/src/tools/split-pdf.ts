import type { Tool } from "@raycast/api";
import { cloudConfirmation, resolveFiles, runForAI } from "../lib/ai";
import { PDF_EXTENSIONS } from "../lib/finder";
import { splitAfterPages, splitBy } from "../lib/tools";
import { isSize, isSplitPoints, sortSplitPoints } from "../lib/validation";

type Input = {
  /** Absolute path (or path starting with `~`) of the PDF file. Use get-finder-selection first when the user means the files selected in Finder. */
  path: string;
  /** Page numbers after which to cut, comma-separated, e.g. `2,5` gives pages 1-2, 3-5 and 6 to the end. */
  afterPages?: string;
  /** Number of pages in each part. Use 1 for one file per page. */
  pagesPerFile?: number;
  /** Number of parts of about the same size. */
  numberOfFiles?: number;
  /** Maximum size of each part, e.g. `10MB` or `500KB`. */
  maxSize?: string;
};

export const confirmation: Tool.Confirmation<Input> = (input) =>
  cloudConfirmation([input.path], PDF_EXTENSIONS, "split");

/**
 * Splits a PDF with Stirling PDF, using exactly one of afterPages, pagesPerFile, numberOfFiles or maxSize.
 * The parts come as a ZIP file, saved next to the original or in the results folder chosen in the preferences.
 */
export default async function tool(input: Input) {
  const { files, problem } = await resolveFiles([input.path], PDF_EXTENSIONS);
  if (problem) return { error: problem };
  if (files.length !== 1) return { error: "Split one PDF at a time." };
  const file = files[0];
  const modes = [input.afterPages, input.pagesPerFile, input.numberOfFiles, input.maxSize].filter(
    (value) => value !== undefined && value !== "",
  );
  if (modes.length > 1) {
    return { error: "Give only one of afterPages, pagesPerFile, numberOfFiles or maxSize." };
  }
  if (input.afterPages && isSplitPoints(input.afterPages)) {
    return runForAI([splitAfterPages(file, sortSplitPoints(input.afterPages.replace(/\s/g, "")))]);
  }
  if (input.pagesPerFile && input.pagesPerFile >= 1) {
    return runForAI([splitBy(file, "pages", String(Math.round(input.pagesPerFile)))]);
  }
  if (input.numberOfFiles && input.numberOfFiles >= 2) {
    return runForAI([splitBy(file, "files", String(Math.round(input.numberOfFiles)))]);
  }
  if (input.maxSize && isSize(input.maxSize)) return runForAI([splitBy(file, "size", input.maxSize.trim())]);
  return { error: "Give afterPages (e.g. 2,5), pagesPerFile, numberOfFiles or maxSize (e.g. 10MB)." };
}
