#!/usr/bin/env node
// A stand-in for yt-dlp in tests. It ignores its command-line arguments and is driven by the environment:
// FAKE_TOUCH (JSON array of paths created as empty files first), FAKE_STDOUT and FAKE_STDERR (lines joined with
// "\n"), FAKE_HANG_MS (how long to wait after printing, default 0) and FAKE_EXIT (exit code, default 0).
import fs from "node:fs";

// A stop arrives as SIGTERM to the process group; exit at once the way a killed tool does.
process.on("SIGTERM", () => process.exit(143));

const lines = (value) => (value ? value.split("\n") : []);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Waits until the text has been handed to the pipe, so the reader sees it even while this process hangs.
const write = (stream, text) => new Promise((resolve) => stream.write(text, () => resolve()));

for (const file of JSON.parse(process.env.FAKE_TOUCH || "[]")) fs.writeFileSync(file, "");
for (const line of lines(process.env.FAKE_STDOUT)) {
  await write(process.stdout, `${line}\n`);
  await sleep(20);
}
for (const line of lines(process.env.FAKE_STDERR)) await write(process.stderr, `${line}\n`);
const hang = Number(process.env.FAKE_HANG_MS || 0);
if (hang > 0) await sleep(hang);
process.exit(Number(process.env.FAKE_EXIT || 0));
