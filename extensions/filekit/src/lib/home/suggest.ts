import { archiveKind } from "../archive/tar";
import { dataFormatOf } from "../dev/structured";
import { extensionOf } from "../filesystem/names";
import { kindOf } from "../kinds";

export interface SelectionShape {
  paths: string[];
  folders: number;
  /** For one selected folder: the names directly inside it, so suggestions fit what it holds. */
  contents?: string[];
}

/** Files that mark a folder as a software project. */
const PROJECT_MARKERS = new Set([
  ".git",
  "package.json",
  "Cargo.toml",
  "go.mod",
  "pyproject.toml",
  "requirements.txt",
  "Package.swift",
  "pom.xml",
  "build.gradle",
  "Gemfile",
  "composer.json",
  "Makefile",
  "CMakeLists.txt",
]);

/** What a folder mostly holds, from the names in it. */
export function folderKind(contents: string[]): "project" | "images" | "media" | "documents" | "mixed" {
  if (contents.some((n) => PROJECT_MARKERS.has(n) || n.endsWith(".xcodeproj"))) return "project";
  const files = contents.filter((n) => !n.startsWith(".") && extensionOf(n));
  if (files.length === 0) return "mixed";
  const share = (test: (n: string) => boolean) => files.filter(test).length / files.length;
  if (share((n) => kindOf(n) === "Images") >= 0.6) return "images";
  if (share((n) => kindOf(n) === "Audio" || kindOf(n) === "Video") >= 0.6) return "media";
  if (share((n) => ["Documents", "PDFs", "Spreadsheets", "Presentations"].includes(kindOf(n))) >= 0.6)
    return "documents";
  return "mixed";
}

/**
 * The File Action ids most worth showing first for this selection, best first. Context only reorders:
 * every action stays reachable through search.
 */
export function suggestActions(sel: SelectionShape): string[] {
  const { paths, folders } = sel;
  if (paths.length === 0) return [];
  const files = paths.length - folders;
  const names = paths.map((p) => p.split("/").pop() ?? p);
  if (folders === 2 && paths.length === 2) return ["compare-folders", "copy-path", "find-duplicates"];
  if (folders === 1 && paths.length === 1) {
    const kind = sel.contents ? folderKind(sel.contents) : "project";
    if (kind === "project")
      return [
        "terminal",
        "project-inspector",
        "export-context",
        "search-in-files",
        "directory-tree",
        "analyze-folder",
        "copy-path",
      ];
    if (kind === "images" || kind === "media")
      return ["find-duplicates", "smart-organize", "analyze-folder", "compress", "search-here", "copy-path"];
    if (kind === "documents")
      return ["smart-organize", "search-here", "find-duplicates", "analyze-folder", "compress", "copy-path"];
    return ["smart-organize", "clean-up", "find-duplicates", "analyze-folder", "search-here", "compress"];
  }
  if (folders === 0) {
    const kinds = new Set(names.map(kindOf));
    if (names.every((n) => archiveKind(n))) return ["extract", "checksum", "copy-path", "move-to"];
    if (names.every((n) => extensionOf(n) === "pdf"))
      return names.length > 1
        ? ["merge-pdfs", "pdf-toolkit", "recognize-text", "compress", "copy-path"]
        : ["pdf-toolkit", "recognize-text", "copy-contents", "copy-path", "move-to"];
    if (kinds.size === 1 && kinds.has("Images"))
      return [
        "convert",
        "media-toolkit",
        "images-to-pdf",
        "recognize-text",
        "strip-metadata",
        "optimize",
        "batch-rename",
      ];
    if (files === 1 && names.every((n) => dataFormatOf(extensionOf(n))))
      return ["format-data", "convert", "copy-contents", "editor"];
    if (kinds.size === 1 && (kinds.has("Audio") || kinds.has("Video")))
      return ["media-toolkit", "convert", "media-info", "copy-path", "move-to"];
    const textual = names.every(
      (n) => kindOf(n) === "Code" || kindOf(n) === "Documents" || dataFormatOf(extensionOf(n)),
    );
    if (textual && files === 2) return ["compare", "editor", "copy-path", "transform-text"];
    if (names.every((n) => kindOf(n) === "Code" || kindOf(n) === "Documents"))
      return ["editor", "transform-text", "copy-contents", "search-in-files", "copy-path"];
  }
  return ["copy-path", "rename", "duplicate", "move-to", "compress", "tags"];
}
