import { homedir } from "os";
import { join, resolve } from "path";
import { fileURLToPath } from "url";

/**
 * A path as people type or paste it: with `~`, in quotes, with the backslashes a terminal adds, as a
 * `file://` link. One that starts from no folder is in the home folder, where a terminal opens too.
 */
export function typedPath(typed: string, home = homedir()): string {
  let path = typed.trim();
  const quoted = /^(["'])(.*)\1$/.exec(path);
  if (quoted) path = quoted[2];
  else if (path.startsWith("file://")) {
    try {
      path = fileURLToPath(path);
    } catch {
      // left as it was typed: FinderGit says that there is nothing there
    }
  } else path = path.replace(/\\(.)/g, "$1");
  if (path === "~") return home;
  if (path.startsWith("~/")) path = join(home, path.slice(2));
  return resolve(home, path);
}
