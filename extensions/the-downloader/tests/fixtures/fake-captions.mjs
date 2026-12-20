#!/usr/bin/env node
// A stand-in for yt-dlp that serves captions. With --dump-json it prints one video's metadata (FAKE_INFO, or a
// video with English captions); with --write-sub it writes abc.en.srt into the folder of its last -o template.
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const info = process.env.FAKE_INFO || '{"id":"abc","title":"A/B: Talk","language":"en","subtitles":{"en":[{}]}}';

if (args.includes("--dump-json")) {
  process.stdout.write(`${info}\n`);
} else if (args.includes("--write-sub")) {
  const template = args[args.lastIndexOf("-o") + 1];
  fs.writeFileSync(path.join(path.dirname(template), "abc.en.srt"), "1\n00:00:00,000 --> 00:00:02,000\nhello world\n\n");
  // FAKE_SEEN names a file that learns where the captions went, for a test to check the scratch folder.
  if (process.env.FAKE_SEEN) fs.writeFileSync(process.env.FAKE_SEEN, path.dirname(template));
}
process.exit(0);
