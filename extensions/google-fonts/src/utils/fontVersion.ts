import { closeSync, openSync, readSync } from "node:fs";

/**
 * The version a font file states in its `head` table (`fontRevision`, 16.16 fixed point), such as "13.002".
 * Reads a few hundred bytes, not the file. Undefined for a collection (.ttc) or a file it can't read.
 */
export function fontVersion(path: string): string | undefined {
  let fd: number;
  try {
    fd = openSync(path, "r");
  } catch {
    return undefined;
  }
  try {
    const read = (position: number, length: number) => {
      const buffer = Buffer.alloc(length);
      if (readSync(fd, buffer, 0, length, position) !== length) throw new Error("Font file is truncated");
      return buffer;
    };
    const header = read(0, 12);
    if (!["\0\x01\0\0", "OTTO", "true"].includes(header.toString("latin1", 0, 4))) return undefined;
    const tables = read(12, header.readUInt16BE(4) * 16);
    for (let at = 0; at < tables.length; at += 16) {
      if (tables.toString("latin1", at, at + 4) !== "head") continue;
      return (read(tables.readUInt32BE(at + 8) + 4, 4).readInt32BE(0) / 65536).toFixed(3);
    }
    return undefined;
  } catch {
    return undefined;
  } finally {
    closeSync(fd);
  }
}

/** The distinct versions across a family's files, usually one. */
export const fontVersions = (paths: string[]): string[] => [
  ...new Set(paths.flatMap((path) => fontVersion(path) ?? [])),
];
