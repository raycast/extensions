// A folder history shaped like Mint's (`folder-shape-history.jsonl`, FolderShape.swift): a key line every 30 readings
// with every folder, the lines between with about a third of them changed, and a few gone. Today's file on Yukun's Mac
// (2026-11-23): 131 readings over 34 days, 14,286 folders on the newest, 81 MB. Made, never copied from a Mac.

import { closeSync, openSync, writeSync } from "node:fs";

export const HOME = "/Users/fixture";
export const TODAY = { readings: 131, days: 34, units: 14_286 };

function folderPath(i: number): string {
  const app = `App ${i % 400}`;
  const kind = ["Library/Application Support", "Library/Caches", "Library/Containers", ".cache", "github"][i % 5];
  return `${HOME}/${kind}/${app}/part-${Math.floor(i / 400)}/data-${i % 7}`;
}

/** Writes the history and returns its size in bytes. `newestAt` is the newest reading (ms). */
export function writeHistory(
  file: string,
  options: { readings: number; days: number; units: number; newestAt: number; changeShare?: number },
): number {
  const { readings, days, units, newestAt } = options;
  const changeShare = options.changeShare ?? 0.3;
  const step = (days * 86_400_000) / readings;
  const sizes = new Float64Array(units).map((_, i) => 16_384 + ((i * 7919) % 900_000));
  const fd = openSync(file, "w");
  let bytes = 0;
  let seed = 12345;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  try {
    for (let r = 0; r < readings; r += 1) {
      const at = Math.floor((newestAt - (readings - 1 - r) * step) / 1000);
      const key = r % 30 === 0;
      const parts: string[] = [];
      const gone: string[] = [];
      for (let i = 0; i < units; i += 1) {
        const changed = key || random() < changeShare;
        if (!changed) continue;
        sizes[i] = Math.max(16_384, sizes[i] + Math.round((random() - 0.4) * 4_000));
        if (!key && i % 997 === r % 997) {
          gone.push(folderPath(i));
          continue;
        }
        const minutes = Math.floor(at / 60);
        parts.push(
          `${JSON.stringify(folderPath(i))}:[${Math.round(sizes[i])},${(i % 300) + 1},${minutes},${minutes - 5}]`,
        );
      }
      // Programs holding a file inside a folder at that moment: Mint writes them on every line, changed or not.
      const holders: string[] = [];
      for (let i = r % 7; i < units; i += 7)
        holders.push(`${JSON.stringify(folderPath(i))}:["mds_stores","App Helper"]`);
      const line =
        `{"at":${at}` +
        (gone.length ? `,"gone":${JSON.stringify(gone)}` : "") +
        `,"h":{${holders.join(",")}}` +
        `,"key":${key}` +
        `,"scope":{"minimumUnitBytes":16777216,"roots":["~","/private/tmp"]}` +
        `,"sizeBasis":"clone-share-v1"` +
        `,"u":{${parts.join(",")}}}\n`;
      bytes += writeSync(fd, line);
    }
  } finally {
    closeSync(fd);
  }
  return bytes;
}
