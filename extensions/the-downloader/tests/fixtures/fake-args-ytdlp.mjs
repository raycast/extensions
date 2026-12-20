#!/usr/bin/env node
// A stand-in for yt-dlp that says what it was asked: each run appends its arguments, as one JSON line, to the file
// FAKE_ARGS names. Then it prints FAKE_STDOUT and FAKE_STDERR (lines joined with "\n") and exits with FAKE_EXIT.
import fs from "node:fs";

if (process.env.FAKE_ARGS) fs.appendFileSync(process.env.FAKE_ARGS, `${JSON.stringify(process.argv.slice(2))}\n`);
const write = (stream, text) => new Promise((resolve) => stream.write(text, () => resolve()));
if (process.env.FAKE_STDOUT) await write(process.stdout, `${process.env.FAKE_STDOUT}\n`);
if (process.env.FAKE_STDERR) await write(process.stderr, `${process.env.FAKE_STDERR}\n`);
process.exit(Number(process.env.FAKE_EXIT || 0));
