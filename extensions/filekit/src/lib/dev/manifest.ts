import { readFile } from "node:fs/promises";
import { isAbsolute, join, relative } from "node:path";
import { hashFile } from "../filesystem/stat";
import { mapLimit } from "../scan/limit";
import { filesToSearch } from "./search";

export interface ManifestLine {
  hash: string;
  path: string;
}

/** SHA256SUMS text (`shasum -a 256` format) for files under `root`, sorted by path. */
export async function buildManifest(
  root: string,
  paths: string[],
  signal?: AbortSignal,
  onProgress?: (n: number) => void,
): Promise<string> {
  const files = (await filesToSearch(paths, { signal }))
    .filter((f) => !/(^|\/)SHA256SUMS(\s\d+)?(\.txt)?$/.test(f))
    .sort();
  let done = 0;
  const hashes = await mapLimit(
    files,
    4,
    async (f) => {
      const h = await hashFile(f, "sha256", signal);
      done += 1;
      onProgress?.(done);
      return h;
    },
    signal,
  );
  return files.map((f, i) => `${hashes[i]}  ${relative(root, f)}`).join("\n") + "\n";
}

export function parseManifest(text: string): ManifestLine[] {
  return text
    .split("\n")
    .map((l) => /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(l.trim()))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ hash: m[1].toLowerCase(), path: m[2] }));
}

export type VerifyStatus = "ok" | "changed" | "missing" | "unsafe";

/** Checks each manifest entry against the files next to the manifest. */
export async function verifyManifest(
  manifestPath: string,
  signal?: AbortSignal,
): Promise<{ path: string; status: VerifyStatus }[]> {
  const root = join(manifestPath, "..");
  const lines = parseManifest(await readFile(manifestPath, "utf8"));
  return mapLimit(
    lines,
    4,
    async (l) => {
      if (isAbsolute(l.path) || l.path.split("/").includes("..")) return { path: l.path, status: "unsafe" as const };
      const h = await hashFile(join(root, l.path), "sha256", signal).catch(() => undefined);
      return {
        path: l.path,
        status: h === undefined ? ("missing" as const) : h === l.hash ? ("ok" as const) : ("changed" as const),
      };
    },
    signal,
  );
}
