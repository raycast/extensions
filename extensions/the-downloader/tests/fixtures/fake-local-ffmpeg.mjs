#!/usr/bin/env node
// A stand-in for ffmpeg converting the audio of a transcript made on this Mac: writes its last argument (the .m4a),
// printing -progress lines on the way. FAKE_FF_HANG_MS: how long it takes; FAKE_FF_EXIT: its exit code (an error line
// on stderr when not 0). FAKE_LOG: a file that gets one JSON line of arguments per run.
import fs from "node:fs";

process.on("SIGTERM", () => process.exit(143));
const args = process.argv.slice(2);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
if (process.env.FAKE_LOG) fs.appendFileSync(process.env.FAKE_LOG, `${JSON.stringify(["ffmpeg", ...args])}\n`);
const output = args.at(-1);
process.stdout.write("out_time_us=30000000\nprogress=continue\n");
const hang = Number(process.env.FAKE_FF_HANG_MS || 0);
if (hang > 0) await sleep(hang);
const exit = Number(process.env.FAKE_FF_EXIT || 0);
if (exit !== 0) {
  process.stderr.write(`${args[args.indexOf("-i") + 1]}: Invalid data found when processing input\n`);
  process.exit(exit);
}
fs.writeFileSync(output, "speech");
process.stdout.write("out_time_us=62000000\nprogress=end\n");
process.exit(0);
