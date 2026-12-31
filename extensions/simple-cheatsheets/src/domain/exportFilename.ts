const WINDOWS_RESERVED_NAMES = new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  ...Array.from({ length: 9 }, (_, index) => `COM${index + 1}`),
  ...Array.from({ length: 9 }, (_, index) => `LPT${index + 1}`),
]);

const MAX_FILENAME_BASE_CHARACTERS = 100;

export function buildExportFilename(input: string): string {
  let base = input
    .normalize("NFC")
    .replace(/[<>:"/\\|?*]/gu, "_")
    .replace(/\s+/gu, " ")
    .trim()
    .replace(/[. ]+$/gu, "");
  base = replaceControlCharacters(base);

  if (base.toLowerCase().endsWith(".md")) {
    base = base.slice(0, -3).replace(/[. ]+$/gu, "");
  }

  base = Array.from(base)
    .slice(0, MAX_FILENAME_BASE_CHARACTERS)
    .join("")
    .replace(/[. ]+$/gu, "");

  if (!base || base === "." || base === "..") {
    base = "cheatsheet";
  }

  const firstSegment = base.split(".", 1)[0].trimEnd().toUpperCase();
  if (WINDOWS_RESERVED_NAMES.has(firstSegment)) {
    const segments = base.split(".");
    segments[0] = `${segments[0]}_`;
    base = segments.join(".");
  }

  return `${base}.md`;
}

export function validateExportFilename(filename: string): string | null {
  if (!filename || filename === "." || filename === "..") {
    return "Enter a file name.";
  }
  if (filename.endsWith(".") || filename.endsWith(" ")) {
    return "The file name cannot end with a period or space.";
  }
  if (!filename.toLowerCase().endsWith(".md")) {
    return "The file name must end with .md.";
  }
  const filenameBase = filename.slice(0, -3).replace(/[. ]+$/u, "");
  if (!filenameBase) {
    return "Enter a name before the .md extension.";
  }
  if (filename.includes("/") || filename.includes("\\")) {
    return "The file name cannot contain folder separators.";
  }
  if (/[<>:"|?*]/u.test(filename) || containsControlCharacter(filename)) {
    return "The file name contains characters that are not allowed on Windows.";
  }
  const baseName = filenameBase.split(".")[0].trimEnd().toUpperCase();
  if (WINDOWS_RESERVED_NAMES.has(baseName)) {
    return `“${baseName}” is a reserved file name on Windows. Choose another name.`;
  }
  return null;
}

function replaceControlCharacters(value: string): string {
  return Array.from(value, (character) => (isControlCharacter(character) ? "_" : character)).join("");
}

function containsControlCharacter(value: string): boolean {
  return Array.from(value).some(isControlCharacter);
}

function isControlCharacter(character: string): boolean {
  const codePoint = character.codePointAt(0) ?? 0;
  return codePoint < 0x20 || codePoint === 0x7f;
}
