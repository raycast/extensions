import type { Tool } from "@raycast/api";
import { extname } from "node:path";
import { cloudConfirmation, resolveFiles, runForAI } from "../lib/ai";
import { IMAGE_EXTENSIONS, OFFICE_EXTENSIONS, sortByName } from "../lib/finder";
import { imagesToPdf, officeToPdf } from "../lib/tools";

const EXTENSIONS = [...OFFICE_EXTENSIONS, ...IMAGE_EXTENSIONS];

type Input = {
  /**
   * Absolute paths (or paths starting with `~`) of Office documents (Word, Excel, PowerPoint, OpenDocument, RTF, text)
   * or images. Use get-finder-selection first when the user means the files selected in Finder.
   */
  paths: string[];
};

export const confirmation: Tool.Confirmation<Input> = (input) =>
  cloudConfirmation(input.paths, EXTENSIONS, "convert to PDF");

/**
 * Converts documents or images to PDF with Stirling PDF. Each document gives its own PDF; all images go into one PDF,
 * sorted by name. Results are new files, saved next to the originals or in the results folder chosen in the preferences.
 */
export default async function tool(input: Input) {
  const { files, problem } = await resolveFiles(input.paths, EXTENSIONS);
  if (problem) return { error: problem };
  const images = files.filter((file) => IMAGE_EXTENSIONS.includes(extname(file).toLowerCase()));
  const documents = files.filter((file) => !images.includes(file));
  return runForAI([
    ...documents.map(officeToPdf),
    ...(images.length > 0
      ? [imagesToPdf(sortByName(images), { fitOption: "maintainAspectRatio", autoRotate: false })]
      : []),
  ]);
}
