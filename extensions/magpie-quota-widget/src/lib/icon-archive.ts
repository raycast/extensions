import { open, writeFile, type FileHandle } from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";

const END_SIGNATURE = Buffer.from("PK\x05\x06");
const END_SIZE = 22;
const BLOCK_SIZE = 4 * 1024 * 1024;
const MAX_ICON_SIZE = 1024 * 1024;
export const supportsZstd = typeof zlib.zstdDecompressSync === "function";

function normalizeSvg(content: string): string {
  let out = content
    .replace(/width="1em"/g, 'width="64"')
    .replace(/height="1em"/g, 'height="64"');
  if (!/viewBox=/i.test(out)) {
    const wm = out.match(/width="([0-9.]+)"/);
    const hm = out.match(/height="([0-9.]+)"/);
    if (wm && hm) {
      out = out.replace(
        "<svg ",
        `<svg viewBox="0 0 ${Math.ceil(Number(wm[1]))} ${Math.ceil(Number(hm[1]))}" `,
      );
    }
  }
  return out.replace(/currentColor/g, "#FFFFFF");
}

async function read(file: FileHandle, position: number, size: number) {
  const buffer = Buffer.allocUnsafe(size);
  let offset = 0;
  while (offset < size) {
    const { bytesRead } = await file.read(
      buffer,
      offset,
      size - offset,
      position + offset,
    );
    if (!bytesRead) throw new Error("Incomplete Magpie archive");
    offset += bytesRead;
  }
  return buffer;
}

function decompress(method: number, data: Buffer): Buffer | undefined {
  const options = { maxOutputLength: MAX_ICON_SIZE };
  if (method === 0) return data;
  if (method === 8) return zlib.inflateRawSync(data, options);
  if (method === 93 && supportsZstd)
    return zlib.zstdDecompressSync(data, options);
}

async function extractDirectory(
  file: FileHandle,
  directory: Buffer,
  zipStart: number,
  directoryStart: number,
  outDir: string,
  extracted: Set<string>,
) {
  let count = 0;
  let pos = 0;
  while (
    pos + 46 <= directory.length &&
    directory.readUInt32LE(pos) === 0x02014b50
  ) {
    const method = directory.readUInt16LE(pos + 10);
    const crc = directory.readUInt32LE(pos + 16);
    const compressed = directory.readUInt32LE(pos + 20);
    const size = directory.readUInt32LE(pos + 24);
    const nameLength = directory.readUInt16LE(pos + 28);
    const extra = directory.readUInt16LE(pos + 30);
    const comment = directory.readUInt16LE(pos + 32);
    const local = zipStart + directory.readUInt32LE(pos + 42);
    const name = directory.toString("utf8", pos + 46, pos + 46 + nameLength);
    pos += 46 + nameLength + extra + comment;
    if (pos > directory.length) break;
    const base = /^assets\/icons\/([\w.-]+\.(?:svg|png))$/.exec(name)?.[1];
    if (
      !base ||
      extracted.has(base) ||
      !size ||
      size > MAX_ICON_SIZE ||
      compressed > MAX_ICON_SIZE ||
      local + 30 > directoryStart
    )
      continue;

    const header = await read(file, local, 30);
    if (
      header.readUInt32LE(0) !== 0x04034b50 ||
      header.readUInt16LE(8) !== method
    )
      continue;
    const start =
      local + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
    if (start + compressed > directoryStart) continue;
    const data = await read(file, start, compressed);
    let raw: Buffer | undefined;
    try {
      raw = decompress(method, data);
    } catch {
      // Skip corrupt entries. Let I/O errors propagate so the cache can retry.
      continue;
    }
    if (!raw || raw.length !== size || zlib.crc32(raw) !== crc) continue;
    const icon = base.endsWith(".svg")
      ? normalizeSvg(raw.toString("utf8"))
      : raw;
    await writeFile(path.join(outDir, base), icon);
    extracted.add(base);
    count++;
  }
  return count;
}

/** Search backwards in bounded blocks. Magpie embeds several ZIPs in its executable. */
export async function extractMagpieIcons(
  exePath: string,
  size: number,
  outDir: string,
) {
  const file = await open(exePath, "r");
  try {
    const extracted = new Set<string>();
    let total = 0;
    for (let end = size; end > 0; end -= BLOCK_SIZE) {
      const start = Math.max(0, end - BLOCK_SIZE);
      // Include a ZIP end record that straddles two blocks.
      const block = await read(
        file,
        start,
        Math.min(size, end + END_SIZE - 1) - start,
      );
      for (
        let pos = block.lastIndexOf(END_SIGNATURE);
        pos >= 0;
        pos = pos ? block.lastIndexOf(END_SIGNATURE, pos - 1) : -1
      ) {
        if (pos + END_SIZE > block.length || start + pos >= end) continue;
        const length = block.readUInt32LE(pos + 12);
        const directoryStart = start + pos - length;
        const zipStart = directoryStart - block.readUInt32LE(pos + 16);
        if (zipStart < 0 || length < 46 || length > BLOCK_SIZE) continue;
        const directory =
          pos >= length
            ? block.subarray(pos - length, pos)
            : await read(file, directoryStart, length);
        total += await extractDirectory(
          file,
          directory,
          zipStart,
          directoryStart,
          outDir,
          extracted,
        );
      }
    }
    return total;
  } finally {
    await file.close();
  }
}
