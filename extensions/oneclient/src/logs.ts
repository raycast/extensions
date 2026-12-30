import { createReadStream } from "node:fs";
import { open, readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream";
import { createGunzip, gunzip } from "node:zlib";
import { promisify } from "node:util";
import { byGameDir, Instance } from "./instances";

export interface Log {
  path: string;
  name: string;
  instances: Instance[];
  modified: Date;
}

const MAX = 64 * 1024 * 1024;
const TAIL = 16384;

export async function readLog(path: string) {
  if (!path.endsWith(".gz")) return readFile(path, "utf8");
  return (await promisify(gunzip)(await readFile(path), { maxOutputLength: MAX })).toString();
}

async function endOf(path: string) {
  if (path.endsWith(".gz")) {
    let end = Buffer.alloc(0);
    let size = 0;
    const unpacked = pipeline(createReadStream(path), createGunzip(), () => {});
    for await (const chunk of unpacked) {
      size += chunk.length;
      if (size > MAX) break;
      end = Buffer.concat([end, chunk]).subarray(-TAIL);
    }
    return { end, size };
  }
  const file = await open(path);
  try {
    const { size } = await file.stat();
    const length = Math.min(size, TAIL);
    const { buffer } = await file.read(Buffer.alloc(length), 0, length, size - length);
    return { end: buffer, size };
  } finally {
    await file.close();
  }
}

export async function tail(path: string) {
  const { end, size } = await endOf(path);
  let position = size + 1;
  const lines = end
    .toString()
    .split("\n")
    .reverse()
    .map((text) => {
      position -= Buffer.byteLength(text) + 1;
      return { id: String(position), text: text.trimEnd() };
    });
  return lines
    .filter((line) => line.text)
    .slice(0, 100)
    .reverse();
}

export async function getLogs(instances: Instance[]) {
  const logs = await Promise.all(
    byGameDir(instances).flatMap(([game, sharing]) =>
      ["logs", "crash-reports"].map(async (folder) => {
        const names = await readdir(join(game, folder)).catch(() => []);
        return Promise.all(
          names
            .filter((name) => /\.(log|log\.gz|txt)$/.test(name))
            .map(async (name): Promise<Log[]> => {
              const path = join(game, folder, name);
              const file = await stat(path).catch(() => undefined);
              return file?.isFile() ? [{ path, name, instances: sharing, modified: file.mtime }] : [];
            }),
        );
      }),
    ),
  );
  return logs.flat(2).sort((a, b) => b.modified.getTime() - a.modified.getTime());
}
