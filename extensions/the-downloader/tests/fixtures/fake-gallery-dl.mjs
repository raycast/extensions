#!/usr/bin/env node
// A stand-in for gallery-dl in tests, driven by the environment: it prints FAKE_FILES (a count, default 0) file paths
// one per line, FAKE_DELAY_MS apart (default 20; after FAKE_SILENT_MS of silence, when set), then writes FAKE_STDERR to stderr and exits FAKE_EXIT (default 0).
// With FAKE_ARGS it first appends its arguments, as one JSON line, to that file. With FAKE_JSON (a file holding an object
// from a link to the text to print) it prints the text for its last argument, the link, the way `-j` prints its list.
import fs from "node:fs";

// A stop arrives as SIGTERM to the process group; exit at once the way a killed tool does.
process.on("SIGTERM", () => process.exit(143));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Waits until the text has been handed to the pipe, so the reader sees it even while this process waits.
const write = (stream, text) => new Promise((resolve) => stream.write(text, () => resolve()));

const args = process.argv.slice(2);
if (process.env.FAKE_ARGS) fs.appendFileSync(process.env.FAKE_ARGS, `${JSON.stringify(args)}\n`);
// FAKE_SILENT_MS: first say nothing for that long, as `-j` does while it collects its list.
if (process.env.FAKE_SILENT_MS) await sleep(Number(process.env.FAKE_SILENT_MS));
if (process.env.FAKE_JSON) {
  const printed = JSON.parse(fs.readFileSync(process.env.FAKE_JSON, "utf8"))[args[args.length - 1]];
  if (printed !== undefined) await write(process.stdout, `${printed}\n`);
}
const files = Number(process.env.FAKE_FILES || 0);
const delay = Number(process.env.FAKE_DELAY_MS || 20);
for (let i = 1; i <= files; i++) {
  await write(process.stdout, `/gallery/site/${i}.jpg\n`);
  await sleep(delay);
}
if (process.env.FAKE_STDERR) await write(process.stderr, `${process.env.FAKE_STDERR}\n`);
process.exit(Number(process.env.FAKE_EXIT || 0));
