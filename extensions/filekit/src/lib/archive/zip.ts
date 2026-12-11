import { open } from "node:fs/promises";
import type { ArchiveEntry } from "./entries";

const EOCD = 0x06054b50;
const ZIP64_LOCATOR = 0x07064b50;
const ZIP64_EOCD = 0x06064b50;
const CENTRAL = 0x02014b50;
const MAX_CENTRAL_BYTES = 256 * 1024 * 1024;

export class ZipFormatError extends Error {}

function decodeName(bytes: Buffer, utf8: boolean): string {
  return utf8 ? bytes.toString("utf8") : bytes.toString("latin1");
}

/** Reads a zip file's central directory: names, uncompressed sizes, folders and symlinks. Nothing is decompressed. */
export async function listZip(path: string): Promise<ArchiveEntry[]> {
  const handle = await open(path, "r");
  try {
    const { size } = await handle.stat();
    const tailLength = Math.min(size, 65_557);
    const tail = Buffer.alloc(tailLength);
    await handle.read(tail, 0, tailLength, size - tailLength);

    let eocd = -1;
    for (let i = tailLength - 22; i >= 0; i -= 1) {
      if (tail.readUInt32LE(i) === EOCD) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) {
      throw new ZipFormatError("This isn't a zip file, or it is damaged");
    }

    let total: number = tail.readUInt16LE(eocd + 10);
    let cdSize: number = tail.readUInt32LE(eocd + 12);
    let cdOffset: number = tail.readUInt32LE(eocd + 16);

    if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
      const loc = eocd - 20;
      if (loc < 0 || tail.readUInt32LE(loc) !== ZIP64_LOCATOR) {
        throw new ZipFormatError("The zip64 directory is missing");
      }
      const recordOffset = Number(tail.readBigUInt64LE(loc + 8));
      const record = Buffer.alloc(56);
      await handle.read(record, 0, 56, recordOffset);
      if (record.readUInt32LE(0) !== ZIP64_EOCD) {
        throw new ZipFormatError("The zip64 directory is damaged");
      }
      total = Number(record.readBigUInt64LE(32));
      cdSize = Number(record.readBigUInt64LE(40));
      cdOffset = Number(record.readBigUInt64LE(48));
    }
    if (cdSize > MAX_CENTRAL_BYTES || cdOffset + cdSize > size) {
      throw new ZipFormatError("The zip directory is damaged or too large");
    }

    const cd = Buffer.alloc(cdSize);
    await handle.read(cd, 0, cdSize, cdOffset);
    const entries: ArchiveEntry[] = [];
    let p = 0;
    for (let i = 0; i < total; i += 1) {
      if (p + 46 > cd.length || cd.readUInt32LE(p) !== CENTRAL) {
        throw new ZipFormatError("The zip directory is damaged");
      }
      const madeBy = cd.readUInt16LE(p + 4);
      const flags = cd.readUInt16LE(p + 8);
      let uncompressed: number = cd.readUInt32LE(p + 24);
      const nameLength = cd.readUInt16LE(p + 28);
      const extraLength = cd.readUInt16LE(p + 30);
      const commentLength = cd.readUInt16LE(p + 32);
      const external = cd.readUInt32LE(p + 38);
      const name = decodeName(cd.subarray(p + 46, p + 46 + nameLength), (flags & 0x800) !== 0);

      if (uncompressed === 0xffffffff) {
        let e = p + 46 + nameLength;
        const end = e + extraLength;
        while (e + 4 <= end) {
          const id = cd.readUInt16LE(e);
          const len = cd.readUInt16LE(e + 2);
          if (id === 0x0001 && len >= 8) {
            uncompressed = Number(cd.readBigUInt64LE(e + 4));
            break;
          }
          e += 4 + len;
        }
      }

      const unixMode = madeBy >> 8 === 3 ? (external >>> 16) & 0o170000 : 0;
      entries.push({
        name,
        size: uncompressed,
        isDirectory: name.endsWith("/") || unixMode === 0o040000,
        isSymlink: unixMode === 0o120000,
        isSpecial: unixMode !== 0 && ![0o100000, 0o040000, 0o120000].includes(unixMode),
      });
      p += 46 + nameLength + extraLength + commentLength;
    }
    return entries;
  } finally {
    await handle.close();
  }
}
