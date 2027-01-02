export interface NameParts {
  base: string;
  ext: string;
}

/**
 * Splits a filename into base and extension (with the dot). Dotfiles such as
 * `.env` and names without a dot have no extension.
 */
export function splitName(name: string): NameParts {
  const dot = name.lastIndexOf(".");
  // "a.txt link" or "v1.0 final" have no extension: an extension never contains whitespace.
  if (dot <= 0 || dot === name.length - 1 || /\s/.test(name.slice(dot))) {
    return { base: name, ext: "" };
  }
  return { base: name.slice(0, dot), ext: name.slice(dot) };
}

/** Finder-style candidate: n = 1 returns the name itself, then "name 2.ext", "name 3.ext", … */
export function candidateName(name: string, n: number, isFolder = false): string {
  if (n <= 1) {
    return name;
  }
  if (isFolder) {
    return `${name} ${n}`;
  }
  const { base, ext } = splitName(name);
  return `${base} ${n}${ext}`;
}

/** The extension without the dot, lower-cased, or "" when there is none. */
export function extensionOf(name: string): string {
  return splitName(name).ext.slice(1).toLowerCase();
}

/**
 * True when the name ends in something that looks like a real file extension: it starts with a
 * letter ("notes.md", "a.tar.gz", "x.mp3"). "Clipboard 18.38.48" and "Report v1.2" don't.
 */
export function hasRealExtension(name: string): boolean {
  return /^[a-z][a-z0-9_+-]{0,15}$/i.test(extensionOf(name));
}

/**
 * The key macOS volumes use to decide whether two names clash: APFS and HFS+ ignore Unicode
 * normalization ("é" typed vs. "é" decomposed) and, by default, letter case. Comparing keys is
 * conservative on case-sensitive volumes, where it only costs an unneeded free name.
 */
export function nameKey(name: string): string {
  return name.normalize("NFC").toLowerCase();
}
