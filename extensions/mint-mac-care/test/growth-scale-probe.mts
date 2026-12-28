// Run in its own process by growth-scale.test.mts so its peak memory is this read's alone: reads a folder history as
// Show Disk Growth does, builds the buckets, and prints the time and the process's peak resident memory.

import { readFolderHistory } from "../src/growth-history.ts";
import { growthModel } from "../src/growth-parts.ts";

const [file, home] = process.argv.slice(2);
const started = performance.now();
const read = await readFolderHistory(file);
if (read.status !== "ok") {
  console.log(JSON.stringify({ status: read.status }));
  process.exit(1);
}
const { model } = growthModel({ history: read.history, rows: [], atlas: [], home, rowsFrom: "file" });
const ms = performance.now() - started;
console.log(
  JSON.stringify({
    status: "ok",
    ms: Math.round(ms),
    maxRSSMB: Math.round(process.resourceUsage().maxRSS / 1024),
    heapMB: Math.round(process.memoryUsage().heapUsed / 2 ** 20),
    readings: read.history.readings,
    folders: read.history.paths.length,
    days: read.history.days.length,
    bytesRead: read.history.bytesRead,
    buckets: model.buckets.length,
  }),
);
