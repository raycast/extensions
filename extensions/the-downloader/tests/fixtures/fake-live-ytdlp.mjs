#!/usr/bin/env node
// A stand-in for yt-dlp recording a live stream, in tests. It ignores its arguments and is driven by the environment:
// FAKE_TOUCH (JSON array of paths created with a few bytes first), FAKE_STDOUT and FAKE_STDERR (lines joined with
// "\n", printed 20 ms apart), then FAKE_TICKS lines printed FAKE_TICK_MS apart from FAKE_TICK (a line where `{n}`
// becomes 1, 2, 3… and `{nn}` the same two digits wide) on stderr, or on stdout with FAKE_TICK_STDOUT=1. Then it
// waits FAKE_HANG_MS, prints FAKE_AFTER lines on stdout and exits FAKE_EXIT (default 0).
// SIGINT (yt-dlp's Ctrl+C): FAKE_INT="ignore" ignores it; otherwise it renames FAKE_INT_RENAME ([from, to]) when
// set, prints FAKE_INT_STDOUT lines, waits FAKE_INT_HANG_MS, and exits FAKE_INT_EXIT (default 0).
// FAKE_INT_TRUNCATE ([path, size]) sets that file's size after the rename, as the tool closing the file.
// SIGTERM ends it at once, as a killed tool ends, after printing FAKE_TERM_STDOUT lines (output already on its way);
// FAKE_TERM="ignore" ignores it, so only SIGKILL ends it.
// FAKE_CHILD_PIDFILE: first starts a child in its process group that ignores SIGTERM and holds none of its pipes
// (an ffmpeg slow to act on it), and writes the child's pid there.
import { spawn } from "node:child_process";
import fs from "node:fs";

const lines = (value) => (value ? value.split("\n") : []);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const write = (stream, text) => new Promise((resolve) => stream.write(text, () => resolve()));

process.on("SIGTERM", async () => {
  if (process.env.FAKE_TERM === "ignore") return;
  for (const line of lines(process.env.FAKE_TERM_STDOUT)) await write(process.stdout, `${line}\n`);
  process.exit(143);
});

let interrupted = false;
process.on("SIGINT", async () => {
  if (process.env.FAKE_INT === "ignore" || interrupted) return;
  interrupted = true;
  if (process.env.FAKE_INT_RENAME) {
    const [from, to] = JSON.parse(process.env.FAKE_INT_RENAME);
    fs.renameSync(from, to);
  }
  if (process.env.FAKE_INT_TRUNCATE) {
    const [file, size] = JSON.parse(process.env.FAKE_INT_TRUNCATE);
    fs.truncateSync(file, size);
  }
  for (const line of lines(process.env.FAKE_INT_STDOUT)) await write(process.stdout, `${line}\n`);
  await sleep(Number(process.env.FAKE_INT_HANG_MS || 0));
  process.exit(Number(process.env.FAKE_INT_EXIT || 0));
});

if (process.env.FAKE_CHILD_PIDFILE) {
  const child = spawn(process.execPath, ["-e", "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);"], {
    stdio: "ignore",
  });
  fs.writeFileSync(process.env.FAKE_CHILD_PIDFILE, String(child.pid));
  child.unref();
}
for (const file of JSON.parse(process.env.FAKE_TOUCH || "[]")) fs.writeFileSync(file, "recorded");
for (const line of lines(process.env.FAKE_STDOUT)) {
  await write(process.stdout, `${line}\n`);
  await sleep(20);
}
for (const line of lines(process.env.FAKE_STDERR)) {
  await write(process.stderr, `${line}\n`);
  await sleep(20);
}
const ticks = Number(process.env.FAKE_TICKS || 0);
const tickStream = process.env.FAKE_TICK_STDOUT ? process.stdout : process.stderr;
for (let n = 1; n <= ticks && !interrupted; n++) {
  const text = (process.env.FAKE_TICK || "")
    .replaceAll("{nn}", String(n).padStart(2, "0"))
    .replaceAll("{n}", String(n));
  // ffmpeg ends its statistics with a carriage return, not a newline.
  await write(tickStream, `${text}\r`);
  await sleep(Number(process.env.FAKE_TICK_MS || 20));
}
const hang = Number(process.env.FAKE_HANG_MS || 0);
if (hang > 0) await sleep(hang);
for (const line of lines(process.env.FAKE_AFTER)) {
  if (interrupted) break;
  await write(process.stdout, `${line}\n`);
  await sleep(20);
}
// A SIGINT being handled finishes on its own.
while (interrupted) await sleep(1000);
process.exit(Number(process.env.FAKE_EXIT || 0));
