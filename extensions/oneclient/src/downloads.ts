import { Cache, getPreferenceValues } from "@raycast/api";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Contents, readContents } from "./jar";

export interface Download {
  path: string;
  hash: string;
  created: Date;
  contents: Contents;
}

const cache = new Cache({ namespace: "files" });

export async function sha1(path: string) {
  const hash = createHash("sha1");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

export async function mapSome<T, R>(items: T[], work: (item: T) => Promise<R>) {
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i]);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return results;
}

export async function remember<T>(key: string, read: () => Promise<T>): Promise<T> {
  const known = cache.get(key);
  if (known) return JSON.parse(known);
  const value = await read();
  cache.set(key, JSON.stringify(value));
  return value;
}

export async function readDownload(path: string): Promise<Download> {
  const { size, mtimeMs, birthtime } = await stat(path);
  const read = async () => ({ contents: await readContents(path), hash: await sha1(path) });
  return { path, created: birthtime, ...(await remember(`${path} ${size} ${mtimeMs}`, read)) };
}

export const downloadsFolder = () => getPreferenceValues<Preferences>().downloads || join(homedir(), "Downloads");

export async function getDownloads() {
  const folder = downloadsFolder();
  const names = (await readdir(folder)).filter((name) => /\.(jar|zip|mrpack)$/i.test(name));
  const files = await mapSome(names, async (name) => {
    const path = join(folder, name);
    const info = await stat(path).catch(() => undefined);
    return info?.isFile() ? [{ path, created: info.birthtimeMs }] : [];
  });
  const newest = files
    .flat()
    .sort((a, b) => b.created - a.created)
    .slice(0, 50);
  const read = await mapSome(newest, ({ path }) => readDownload(path).catch(() => undefined));
  const usable = read.filter((d) => !!d).filter((d) => d.contents.kinds.length);
  return usable.filter((d, i) => usable.findIndex((other) => other.hash === d.hash) === i);
}

export const title = ({ contents, path }: Download) => contents.name ?? basename(path);

export function sameRelease(download: Download, downloads: Download[]) {
  const release = ({ contents: { ids, version } }: Download) =>
    ids.length && version ? `${ids[0]} ${version.split("+")[0]}` : undefined;
  const wanted = release(download);
  return [download, ...downloads.filter((d) => wanted && d.hash !== download.hash && release(d) === wanted)];
}
