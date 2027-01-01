import { getSelectedFinderItems } from "@raycast/api";
import { statSync } from "node:fs";
import { basename, extname } from "node:path";

export const PDF_EXTENSIONS = [".pdf"];
export const OFFICE_EXTENSIONS = [
  ".doc",
  ".docx",
  ".odt",
  ".rtf",
  ".xls",
  ".xlsx",
  ".ods",
  ".csv",
  ".ppt",
  ".pptx",
  ".odp",
  ".txt",
];

export const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".bmp", ".tif", ".tiff", ".webp"];

/** Files selected in Finder with one of the extensions; empty when Finder has no usable selection. */
export async function getSelectedFiles(extensions: string[]): Promise<string[]> {
  try {
    const items = await getSelectedFinderItems();
    return filterFiles(
      items.map((item) => item.path),
      extensions,
    );
  } catch {
    return [];
  }
}

export function filterFiles(paths: string[], extensions?: string[]): string[] {
  return paths.filter((path) => isFile(path) && (!extensions || extensions.includes(extname(path).toLowerCase())));
}

export function sortByName(paths: string[]): string[] {
  return [...paths].sort((a, b) => basename(a).localeCompare(basename(b), undefined, { numeric: true }));
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}
