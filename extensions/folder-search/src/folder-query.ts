import { statSync } from "node:fs";
import { homedir } from "node:os";
import { resolve, sep } from "node:path";

export function parseFolderQuery(input: string) {
  const exclusions: string[] = [];
  const term = input.replace(
    /(^|\s)-path:(?:"([^"]+)"|'([^']+)'|([^\s"']+))(?=\s|$)/g,
    (match, _space, doubleQuoted, singleQuoted, bare) => {
      const path: string = doubleQuoted ?? singleQuoted ?? bare;
      if (path !== "~" && !path.startsWith("~/") && !path.startsWith("/")) return match;
      exclusions.push(resolve(path.startsWith("~") ? homedir() + path.slice(1) : path));
      return "";
    },
  );

  // Check the filesystem only when the spelling differs, once per candidate prefix.
  const aliases = new Map<string, boolean>();
  function matchesRoot(path: string, root: string) {
    if (root === sep || path === root || path.startsWith(root + sep)) return true;
    if (path.length > root.length && path[root.length] !== sep) return false;
    const prefix = path.slice(0, root.length);
    if (prefix.toLowerCase() !== root.toLowerCase()) return false;
    const key = root + "\0" + prefix;
    const cached = aliases.get(key);
    if (cached !== undefined) return cached;
    try {
      const expected = statSync(root, { bigint: true });
      const actual = statSync(prefix, { bigint: true });
      const same = expected.dev === actual.dev && expected.ino === actual.ino;
      aliases.set(key, same);
      return same;
    } catch {
      aliases.set(key, false);
      return false;
    }
  }

  return {
    term: exclusions.length ? term.trim() : input,
    excludes: (path: string) => exclusions.some((root) => matchesRoot(path, root)),
  };
}
