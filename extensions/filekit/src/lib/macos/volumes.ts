import { lstat, readdir, statfs } from "node:fs/promises";
import { join } from "node:path";
import { runFile } from "../shell/run";

export interface Volume {
  name: string;
  path: string;
  total: number;
  free: number;
  internal: boolean;
  ejectable: boolean;
  fileSystem: string;
  readOnly: boolean;
}

function plistValue(xml: string, key: string): string | undefined {
  const m = new RegExp(`<key>${key}</key>\\s*<(string|true|false|integer)\\s*/?>([^<]*)`).exec(xml);
  if (!m) return undefined;
  return m[1] === "true" || m[1] === "false" ? m[1] : m[2];
}

/** Mounted volumes under /Volumes with size, free space and whether they can be ejected. */
export async function listVolumes(): Promise<Volume[]> {
  const names = await readdir("/Volumes").catch(() => [] as string[]);
  const out: Volume[] = [];
  for (const name of names) {
    const path = join("/Volumes", name);
    const s = await lstat(path).catch(() => undefined);
    if (!s || (!s.isDirectory() && !s.isSymbolicLink())) continue;
    const fs = await statfs(path).catch(() => undefined);
    const info = await runFile("/usr/sbin/diskutil", ["info", "-plist", path], { timeoutMs: 10_000 }).then(
      (r) => r.stdout,
      () => "",
    );
    out.push({
      name,
      path: s.isSymbolicLink() ? "/" : path,
      total: fs ? Number(fs.blocks) * Number(fs.bsize) : 0,
      free: fs ? Number(fs.bavail) * Number(fs.bsize) : 0,
      internal: plistValue(info, "Internal") === "true",
      ejectable:
        plistValue(info, "Ejectable") === "true" || plistValue(info, "RemovableMediaOrExternalDevice") === "true",
      fileSystem: plistValue(info, "FilesystemName") ?? plistValue(info, "FilesystemType") ?? "",
      readOnly: plistValue(info, "WritableVolume") === "false",
    });
  }
  return out.sort((a, b) => Number(b.internal) - Number(a.internal) || a.name.localeCompare(b.name));
}

export async function ejectVolume(path: string): Promise<void> {
  await runFile("/usr/sbin/diskutil", ["eject", path], { timeoutMs: 60_000 });
}
