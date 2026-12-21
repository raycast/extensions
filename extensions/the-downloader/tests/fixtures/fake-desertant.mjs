#!/usr/bin/env node
// A stand-in for desertant. `--version` prints a version; `info voz --json` says whether the model is downloaded
// (FAKE_DA_MODEL=missing: not yet; =broken: no JSON). `voz --quiet --format txt <file>` waits FAKE_DA_HANG_MS, then by
// FAKE_DA_MODE: speech (default) prints two sentences, silence exits 1 with "no speech found", fail exits 2 with an
// error naming the file. FAKE_LOG: a file that gets one JSON line of arguments per run.
import fs from "node:fs";

process.on("SIGTERM", () => process.exit(143));
const args = process.argv.slice(2);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
if (process.env.FAKE_LOG) fs.appendFileSync(process.env.FAKE_LOG, `${JSON.stringify(["desertant", ...args])}\n`);

if (args[0] === "--version") {
  process.stdout.write("1.0.9 (desert-ant-core 7.0.3)\n");
  process.exit(0);
}
if (args[0] === "info") {
  if (process.env.FAKE_DA_MODEL === "broken") process.stdout.write("not json\n");
  else process.stdout.write(`${JSON.stringify({ id: "voz", downloaded: process.env.FAKE_DA_MODEL !== "missing" })}\n`);
  process.exit(0);
}
if (args[0] === "pull") {
  // FAKE_DA_PULL: fail (exit 1 with an error), hang (until stopped); otherwise the model is there after it.
  if (process.env.FAKE_DA_PULL === "hang") await sleep(60_000);
  if (process.env.FAKE_DA_PULL === "fail") {
    process.stderr.write("Error: couldn't reach the model server at https://example.invalid/voz\n");
    process.exit(1);
  }
  process.stdout.write("ready  voz was downloaded.\n");
  process.exit(0);
}
if (args[0] === "voz") {
  const file = args.at(-1);
  if (!fs.existsSync(file)) {
    process.stderr.write(`Error: cannot open ${file}\n`);
    process.exit(3);
  }
  const hang = Number(process.env.FAKE_DA_HANG_MS || 0);
  if (hang > 0) await sleep(hang);
  const mode = process.env.FAKE_DA_MODE || "speech";
  if (mode === "silence") {
    process.stderr.write(`Error: no speech found in ${file}\n`);
    process.exit(1);
  }
  if (mode === "fail") {
    process.stderr.write(`Error: the model could not read ${file}\n`);
    process.exit(2);
  }
  process.stdout.write("Hello from the talk.\nThis is the second sentence.\n");
  process.exit(0);
}
process.exit(64);
