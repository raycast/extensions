import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";

/** Streams the lines of a plain or gzipped file. */
export async function readLines(path: string, onLine: (line: string) => void): Promise<void> {
  const text = new PassThrough();
  const lines = createInterface({ input: text, crlfDelay: Infinity });
  // readline repeats stream errors, which the pipeline already reports.
  lines.on("line", onLine).on("error", () => {});
  const file = createReadStream(path);
  try {
    await (path.endsWith(".gz") ? pipeline(file, createGunzip(), text) : pipeline(file, text));
  } finally {
    lines.close();
  }
}
