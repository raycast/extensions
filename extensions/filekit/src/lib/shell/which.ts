import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { delimiter, isAbsolute, join } from "node:path";

/** Raycast doesn't inherit the login shell's PATH, so look in the usual places ourselves. */
export const DEFAULT_SEARCH_PATHS = ["/usr/bin", "/bin", "/usr/sbin", "/sbin", "/opt/homebrew/bin", "/usr/local/bin"];

export function parseExtraPaths(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  return raw
    .split(delimiter)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && isAbsolute(p));
}

export function searchPaths(extra: string[] = []): string[] {
  return [...new Set([...extra, ...DEFAULT_SEARCH_PATHS])];
}

/** Returns the absolute path of an executable, or undefined. `name` must be a bare command name. */
export async function which(name: string, paths: string[] = DEFAULT_SEARCH_PATHS): Promise<string | undefined> {
  if (!/^[A-Za-z0-9._+-]+$/.test(name)) {
    return undefined;
  }
  for (const dir of paths) {
    const candidate = join(dir, name);
    try {
      const info = await stat(candidate);
      if (!info.isFile()) {
        continue;
      }
      await access(candidate, constants.X_OK);
      return candidate;
    } catch {
      // keep looking
    }
  }
  return undefined;
}
