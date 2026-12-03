import type { Tool } from "@raycast/api";
import { cloudConfirmation, resolveFiles, runForAI } from "../lib/ai";
import { PDF_EXTENSIONS } from "../lib/finder";
import { merge } from "../lib/tools";

type Input = {
  /**
   * Absolute paths (or paths starting with `~`) of the PDF files, in the order they must appear in the result.
   * Needs at least two files. Leave empty to use the PDF files selected in Finder, sorted by name.
   */
  paths?: string[];
};

export const confirmation: Tool.Confirmation<Input> = (input) =>
  cloudConfirmation(input.paths, PDF_EXTENSIONS, "merge");

/** Merges several PDF files into one with Stirling PDF. The result is saved next to the first file. */
export default async function tool(input: Input) {
  const { files, problem } = await resolveFiles(input.paths, PDF_EXTENSIONS);
  if (problem) return { error: problem };
  const ordered = input.paths?.length
    ? files
    : [...files].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (ordered.length < 2) return { error: "Merging needs at least two PDF files." };
  return runForAI([merge(ordered, { generateToc: false, removeCertSign: true })]);
}
