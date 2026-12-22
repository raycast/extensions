import { existsSync, readdirSync, readlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { USER_FONTS_DIR } from "./install";

/**
 * Homebrew moves a cask's fonts into ~/Library/Fonts and leaves a link to each one in its Caskroom.
 * Those links are how it finds the files again: if one is gone, `brew uninstall` stops with "It seems
 * the Font source … is not there". So the extension never moves them.
 */
const CASKROOMS = ["/opt/homebrew/Caskroom", "/usr/local/Caskroom"];

/**
 * The cask of every font file Homebrew placed in ~/Library/Fonts, by absolute path. Throws when a
 * Caskroom exists but can't be read: "unknown" must never be taken for "not Homebrew's".
 */
export function homebrewFonts(roots = CASKROOMS, fontsDir = USER_FONTS_DIR): Map<string, string> {
  const fonts = new Map<string, string>();
  const walk = (dir: string, cask: string) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, d.name);
      if (d.isSymbolicLink()) {
        const target = resolve(dir, readlinkSync(path));
        if (dirname(target) === fontsDir) fonts.set(target, cask);
      } else if (d.isDirectory() && d.name !== ".metadata") {
        walk(path, cask);
      }
    }
  };
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const cask of readdirSync(root)) if (cask.startsWith("font-")) walk(join(root, cask), cask);
  }
  return fonts;
}
