import { access, stat as realStat } from "node:fs/promises";
import { tmpdir } from "node:os";

export { access };

/** Hides the ClaudeScope of this machine, so that no test can find and run it. */
export async function stat(path: string) {
  if (path.endsWith("/claudescope") && !path.startsWith(tmpdir())) {
    throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
  }
  return realStat(path);
}
