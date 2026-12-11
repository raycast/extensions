import { extensionOf } from "./filesystem/names";

export type FileKind =
  | "Images"
  | "Documents"
  | "PDFs"
  | "Spreadsheets"
  | "Presentations"
  | "Audio"
  | "Video"
  | "Archives"
  | "Code"
  | "Installers"
  | "Fonts"
  | "Other";

export const KIND_ORDER: readonly FileKind[] = [
  "Images",
  "Documents",
  "PDFs",
  "Spreadsheets",
  "Presentations",
  "Audio",
  "Video",
  "Archives",
  "Code",
  "Installers",
  "Fonts",
  "Other",
];

const TABLE: Record<Exclude<FileKind, "Other">, string[]> = {
  Images: [
    "png",
    "jpg",
    "jpeg",
    "heic",
    "heif",
    "gif",
    "webp",
    "avif",
    "tif",
    "tiff",
    "bmp",
    "svg",
    "psd",
    "raw",
    "dng",
    "cr2",
    "cr3",
    "nef",
    "arw",
    "ico",
    "icns",
  ],
  Documents: ["txt", "md", "markdown", "rtf", "doc", "docx", "odt", "pages", "tex", "epub", "log"],
  PDFs: ["pdf"],
  Spreadsheets: ["xls", "xlsx", "csv", "tsv", "numbers", "ods"],
  Presentations: ["ppt", "pptx", "key", "odp"],
  Audio: ["mp3", "m4a", "wav", "aif", "aiff", "flac", "aac", "ogg", "opus", "caf", "wma"],
  Video: ["mp4", "mov", "m4v", "mkv", "avi", "webm", "wmv", "flv", "mpg", "mpeg", "3gp"],
  Archives: ["zip", "tar", "gz", "tgz", "bz2", "xz", "7z", "rar", "zst"],
  Code: [
    "js",
    "mjs",
    "cjs",
    "ts",
    "tsx",
    "jsx",
    "py",
    "rb",
    "go",
    "rs",
    "java",
    "kt",
    "swift",
    "c",
    "h",
    "cpp",
    "hpp",
    "cs",
    "php",
    "sh",
    "zsh",
    "bash",
    "json",
    "yaml",
    "yml",
    "toml",
    "xml",
    "html",
    "htm",
    "css",
    "scss",
    "sql",
    "ipynb",
    "lua",
    "dart",
  ],
  Installers: ["dmg", "pkg", "mpkg", "app", "xip", "iso"],
  Fonts: ["ttf", "otf", "woff", "woff2", "ttc"],
};

const BY_EXT = new Map<string, FileKind>();
for (const [kind, exts] of Object.entries(TABLE) as [FileKind, string[]][]) {
  for (const ext of exts) BY_EXT.set(ext, kind);
}

export function kindOfExtension(ext: string): FileKind {
  return BY_EXT.get(ext.toLowerCase()) ?? "Other";
}

export function kindOf(name: string): FileKind {
  return kindOfExtension(extensionOf(name));
}
