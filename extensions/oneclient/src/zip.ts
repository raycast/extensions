import { FileHandle, open } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { crc32, createInflateRaw, inflateRaw } from "node:zlib";
import { promisify } from "node:util";

interface Entry {
  name: string;
  method: number;
  crc: number;
  packed: number;
  size: number;
  offset: number;
}

export interface Zip {
  names: string[];
  read: (name: string) => Promise<Buffer | undefined>;
  verify: () => Promise<void>;
}

const inflate = promisify(inflateRaw) as (data: Buffer, options: { maxOutputLength: number }) => Promise<Buffer>;
const DAMAGED = "The file is damaged or not fully downloaded";
const MAX_LIST = 64 * 1024 * 1024;
const MAX_READ = 16 * 1024 * 1024;
const MAX_TOTAL = 8 * 1024 * 1024 * 1024;
const CHUNK = 1024 * 1024;

async function bytes(file: FileHandle, length: number, position: number) {
  const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, position);
  if (bytesRead !== length) throw new Error(DAMAGED);
  return buffer;
}

async function entries(file: FileHandle) {
  const { size } = await file.stat();
  const length = Math.min(size, 22 + 0xffff);
  const end = await bytes(file, length, size - length);
  const at = end.lastIndexOf("PK\x05\x06", undefined, "latin1");
  if (at < 0 || at + 22 > length) throw new Error(DAMAGED);
  const [count, listSize, start] = [end.readUInt16LE(at + 10), end.readUInt32LE(at + 12), end.readUInt32LE(at + 16)];
  if (start === 0xffffffff || count === 0xffff || listSize > MAX_LIST)
    throw new Error("The file is too large to check");
  const list = await bytes(file, listSize, start);
  const found: Entry[] = [];
  for (let i = 0, p = 0; i < count; i++) {
    if (p + 46 > list.length || list.readUInt32LE(p) !== 0x02014b50) throw new Error(DAMAGED);
    const nameEnd = p + 46 + list.readUInt16LE(p + 28);
    found.push({
      name: list.toString("utf8", p + 46, nameEnd),
      method: list.readUInt16LE(p + 10),
      crc: list.readUInt32LE(p + 16),
      packed: list.readUInt32LE(p + 20),
      size: list.readUInt32LE(p + 24),
      offset: list.readUInt32LE(p + 42),
    });
    p = nameEnd + list.readUInt16LE(p + 30) + list.readUInt16LE(p + 32);
    if (p > list.length || (i === count - 1 && p !== list.length)) throw new Error(DAMAGED);
  }
  return found;
}

async function startOf(file: FileHandle, { offset, method }: Entry) {
  const header = await bytes(file, 30, offset);
  if (header.readUInt32LE(0) !== 0x04034b50) throw new Error(DAMAGED);
  if (method !== 0 && method !== 8) throw new Error("The file is packed in a way that can't be read");
  return offset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
}

async function* chunks(file: FileHandle, entry: Entry) {
  const start = await startOf(file, entry);
  for (let at = 0; at < entry.packed; at += CHUNK) {
    yield await bytes(file, Math.min(CHUNK, entry.packed - at), start + at);
  }
}

async function check(file: FileHandle, entry: Entry) {
  let [size, crc] = [0, 0];
  const count = async (parts: AsyncIterable<Buffer>) => {
    for await (const part of parts) {
      size += part.length;
      if (size > entry.size) throw new Error(DAMAGED);
      crc = crc32(part, crc);
    }
  };
  if (entry.method === 8) await pipeline(chunks(file, entry), createInflateRaw(), count);
  else await count(chunks(file, entry));
  if (size !== entry.size || crc !== entry.crc) throw new Error(DAMAGED);
}

async function content(file: FileHandle, entry: Entry) {
  const data = await bytes(file, entry.packed, await startOf(file, entry));
  const text = entry.method === 0 ? data : await inflate(data, { maxOutputLength: Math.max(entry.size, 1) });
  if (text.length !== entry.size || crc32(text) !== entry.crc) throw new Error(DAMAGED);
  return text;
}

export async function withZip<T>(path: string, work: (zip: Zip) => Promise<T>) {
  const file = await open(path);
  try {
    const all = await entries(file);
    return await work({
      names: all.map((e) => e.name),
      read: async (name) => {
        const entry = all.find((e) => e.name === name);
        if (entry && Math.max(entry.packed, entry.size) > MAX_READ) throw new Error("The file is too large to check");
        return entry && content(file, entry);
      },
      verify: async () => {
        if (all.reduce((total, e) => total + e.size, 0) > MAX_TOTAL) throw new Error("The file is too large to check");
        for (const entry of all) {
          await check(file, entry).catch(() => {
            throw new Error(DAMAGED);
          });
        }
      },
    });
  } finally {
    await file.close();
  }
}
