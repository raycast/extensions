import type { Tool } from "@raycast/api";
import { cloudConfirmation, resolveFiles, runForAI } from "../lib/ai";
import { PDF_EXTENSIONS } from "../lib/finder";
import { merge } from "../lib/tools";

type Input = {
  /**
   * Absolute paths (or paths starting with `~`) of the PDF files, in the order they must appear in the result.
   * Needs at least two files. Use get-finder-selection first when the user means the files selected in Finder.
   */
  paths: string[];
};

export const confirmation: Tool.Confirmation<Input> = (input) =>
  cloudConfirmation(input.paths, PDF_EXTENSIONS, "merge");

/** Merges several PDF files into one with Stirling PDF. The result is saved next to the first file or in the results folder chosen in the preferences. */
export default async function tool(input: Input) {
  const { files, problem } = await resolveFiles(input.paths, PDF_EXTENSIONS);
  if (problem) return { error: problem };
  if (files.length < 2) return { error: "Merging needs at least two PDF files." };
  return runForAI([merge(files, { generateToc: false, removeCertSign: true })]);
}
