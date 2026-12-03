import type { Tool } from "@raycast/api";
import { cloudConfirmation, resolveFiles, runForAI } from "../lib/ai";
import { PDF_EXTENSIONS } from "../lib/finder";
import { watermarkText } from "../lib/tools";

type Input = {
  /** Absolute paths (or paths starting with `~`) of the PDF files. Use get-finder-selection first when the user means the files selected in Finder. */
  paths: string[];
  /** The watermark text, e.g. `CONFIDENTIAL` or `DRAFT`. */
  text: string;
  /** Opacity from 0.1 to 1. Defaults to 0.3. */
  opacity?: number;
};

export const confirmation: Tool.Confirmation<Input> = (input) =>
  cloudConfirmation(input.paths, PDF_EXTENSIONS, `add the watermark "${input.text}"`);

/** Adds a repeated, diagonal text watermark to PDF files with Stirling PDF. Results are new files, saved next to the originals or in the results folder chosen in the preferences. */
export default async function tool(input: Input) {
  if (!input.text?.trim()) return { error: "Give the watermark text." };
  const { files, problem } = await resolveFiles(input.paths, PDF_EXTENSIONS);
  if (problem) return { error: problem };
  const opacity = Math.min(1, Math.max(0.1, input.opacity ?? 0.3));
  return runForAI(
    files.map((file) =>
      watermarkText(file, {
        text: input.text.trim(),
        fontSize: 40,
        rotation: 45,
        opacity,
        color: "#808080",
        flatten: false,
      }),
    ),
  );
}
