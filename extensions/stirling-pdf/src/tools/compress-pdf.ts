import type { Tool } from "@raycast/api";
import { cloudConfirmation, resolveFiles, runForAI } from "../lib/ai";
import { PDF_EXTENSIONS } from "../lib/finder";
import { compress } from "../lib/tools";

type Input = {
  /** Absolute paths (or paths starting with `~`) of the PDF files. Use get-finder-selection first when the user means the files selected in Finder. */
  paths: string[];
  /** Compression level from 1 (lightest) to 9 (strongest). Defaults to 5. */
  level?: number;
};

export const confirmation: Tool.Confirmation<Input> = (input) =>
  cloudConfirmation(input.paths, PDF_EXTENSIONS, "compress");

/** Compresses PDF files with Stirling PDF. Results are new files, saved next to the originals or in the results folder chosen in the preferences. */
export default async function tool(input: Input) {
  const { files, problem } = await resolveFiles(input.paths, PDF_EXTENSIONS);
  if (problem) return { error: problem };
  const level = Math.min(9, Math.max(1, Math.round(input.level ?? 5)));
  return runForAI(files.map((file) => compress(file, level)));
}
