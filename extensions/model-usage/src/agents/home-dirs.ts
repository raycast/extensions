import os from "node:os";
import path from "node:path";

/** `~` or `~/…` means the home folder; `~user` and everything else is left alone. */
const HOME_PREFIX = /^~(?=\/|$)/;

function expandHome(entry: string, homeDir: string): string {
  return HOME_PREFIX.test(entry) ? path.join(homeDir, entry.slice(1)) : entry;
}

/**
 * The extra CLI home folders from a free-text preference (`additionalCodexHomes`,
 * `additionalClaudeHomes`) as absolute paths. Entries are separated by commas or new lines, may
 * start with `~`, and the same folder written two ways is kept once.
 */
export function parseAdditionalHomes(list: string, homeDir: string = os.homedir()): string[] {
  const folders = list
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => path.resolve(expandHome(part, homeDir)));
  return Array.from(new Set(folders));
}
