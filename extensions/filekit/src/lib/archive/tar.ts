import type { ArchiveEntry } from "./entries";

/**
 * Combines `tar -tf` (exact names, one per line) with `tar -tvf` (type and size) into entries.
 * Lines are matched by position; both listings come from the same archive in the same order.
 */
export function parseTarListing(names: string, verbose: string): ArchiveEntry[] {
  const nameLines = names.split("\n").filter((l) => l.length > 0);
  const verboseLines = verbose.split("\n").filter((l) => l.length > 0);
  if (nameLines.length !== verboseLines.length) {
    throw new Error("The archive listing is inconsistent");
  }
  return nameLines.map((name, i) => {
    const line = verboseLines[i];
    const type = line[0];
    const fields = line.trim().split(/\s+/);
    const size = Number.parseInt(fields[4] ?? "", 10);
    const hardlink = type === "h" ? / link to (.+)$/.exec(line)?.[1] : undefined;
    return {
      name,
      size: Number.isFinite(size) ? size : 0,
      isDirectory: type === "d",
      isSymlink: type === "l",
      ...(type === "h" ? { hardlinkTarget: hardlink ?? "" } : {}),
      isSpecial: !["-", "d", "l", "h"].includes(type),
    };
  });
}

const TAR_SUFFIXES = [".tar.gz", ".tar.bz2", ".tar.xz", ".tar.zst", ".tgz", ".tbz", ".tbz2", ".txz", ".tar"];

export type ArchiveKind = "zip" | "tar";

export function archiveKind(name: string): { kind: ArchiveKind; base: string } | undefined {
  const lower = name.toLowerCase();
  if (lower.endsWith(".zip")) {
    return { kind: "zip", base: name.slice(0, -4) };
  }
  const suffix = TAR_SUFFIXES.find((s) => lower.endsWith(s));
  return suffix ? { kind: "tar", base: name.slice(0, -suffix.length) } : undefined;
}
