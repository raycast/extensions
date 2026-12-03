import type { Tool } from "@raycast/api";
import { cloudConfirmation, resolveFiles, runForAI } from "../lib/ai";
import { PDF_EXTENSIONS } from "../lib/finder";
import { extractPages, rearrangePreset, removePages, rotate } from "../lib/tools";
import { isPageList } from "../lib/validation";

type Input = {
  /** Absolute path (or path starting with `~`) of the PDF file. Use get-finder-selection first when the user means the files selected in Finder. */
  path: string;
  /**
   * What to do: `rotate` (all pages), `remove` (the given pages), `keep` (only the given pages, in the given order,
   * also used to reorder or extract pages) or `reverse` (reverse the page order).
   */
  operation: string;
  /** Pages for remove and keep, e.g. `1,3,5-9`. Page numbers start at 1. */
  pages?: string;
  /** Clockwise rotation for rotate: 90, 180 or 270. Defaults to 90. */
  angle?: number;
};

export const confirmation: Tool.Confirmation<Input> = (input) =>
  cloudConfirmation([input.path], PDF_EXTENSIONS, "change its pages");

/** Rotates, removes, keeps or reorders the pages of a PDF with Stirling PDF. Results are new files, saved next to the originals or in the results folder chosen in the preferences. */
export default async function tool(input: Input) {
  const { files, problem } = await resolveFiles([input.path], PDF_EXTENSIONS);
  if (problem) return { error: problem };
  if (files.length !== 1) return { error: "Organize one PDF at a time." };
  const file = files[0];
  const pages = (input.pages ?? "").replace(/\s/g, "");
  switch (input.operation) {
    case "rotate": {
      const angle = input.angle ?? 90;
      if (![90, 180, 270].includes(angle)) return { error: "angle must be 90, 180 or 270." };
      return runForAI([rotate(file, angle)]);
    }
    case "remove":
    case "keep":
      if (!isPageList(pages)) return { error: "Give pages such as 1,3,5-9." };
      return runForAI([input.operation === "remove" ? removePages(file, pages) : extractPages(file, pages)]);
    case "reverse":
      return runForAI([rearrangePreset(file, "REVERSE_ORDER")]);
    default:
      return { error: "operation must be rotate, remove, keep or reverse." };
  }
}
