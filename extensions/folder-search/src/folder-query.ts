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

  return {
    term: exclusions.length ? term.trim() : input,
    excludes: (path: string) => exclusions.some((root) => root === sep || path === root || path.startsWith(root + sep)),
  };
}
