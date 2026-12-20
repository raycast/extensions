#!/usr/bin/env node
// A stand-in for ffmpeg finishing a recording, in tests. A run without `-progress` is the probe (`ffmpeg -i …`), one
// with it the conversion. Driven by the environment:
// FAKE_FF_ON_PROBE: a path created when the probe starts; FAKE_FF_PROBE_HANG_MS: how long the probe then takes.
// FAKE_FF_ON_CONVERT: a path created when the conversion starts; FAKE_FF_CREATE ([path, text]): a file written then.
// FAKE_FF_REAL=1: after that, the machine's ffmpeg does the real work with the same arguments. Otherwise the probe
// describes each input as MPEG-TS with H.264 video, and the conversion fails after FAKE_FF_CONVERT_HANG_MS.
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const args = process.argv.slice(2);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const converting = args.includes("-progress");

if (converting) {
  if (process.env.FAKE_FF_ON_CONVERT) fs.writeFileSync(process.env.FAKE_FF_ON_CONVERT, "");
  if (process.env.FAKE_FF_CREATE) {
    const [file, text] = JSON.parse(process.env.FAKE_FF_CREATE);
    fs.writeFileSync(file, text);
  }
} else {
  if (process.env.FAKE_FF_ON_PROBE) fs.writeFileSync(process.env.FAKE_FF_ON_PROBE, "");
}

if (process.env.FAKE_FF_REAL) {
  const real = spawnSync("ffmpeg", args, { stdio: "inherit" });
  process.exit(real.status ?? 1);
}

if (converting) {
  await sleep(Number(process.env.FAKE_FF_CONVERT_HANG_MS || 0));
  process.exit(1);
}
const inputs = args.filter((_, i) => args[i - 1] === "-i");
inputs.forEach((input, i) => {
  process.stderr.write(`Input #${i}, mpegts, from '${input}':\n  Stream #${i}:0[0x100]: Video: h264 (High)\n`);
});
await sleep(Number(process.env.FAKE_FF_PROBE_HANG_MS || 0));
process.exit(1);
