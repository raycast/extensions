import os from "node:os";
import path from "node:path";

/**
 * The extra CLI home folders from a free-text preference (`additionalCodexHomes`,
 * `additionalClaudeHomes`) as absolute paths. Entries are separated by commas or new lines, may
 * start with `~`, and the same folder written two ways is kept once.
 */
export function parseAdditionalHomes(
  list: string,
  homeDir: string = os.homedir(),
  platform = process.platform,
): string[] {
  const windows = platform === "win32";
  const paths = windows ? path.win32 : path.posix;
  const prefix = windows ? /^(?:~|%USERPROFILE%)(?=[\\/]|$)/i : /^~(?=\/|$)/;
  const folders = list
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => paths.resolve(part.replace(prefix, () => homeDir)));
  const unique = new Map<string, string>();
  for (const folder of folders) {
    const key = windows ? folder.toLowerCase() : folder;
    if (!unique.has(key)) unique.set(key, folder);
  }
  return [...unique.values()];
}
