import axios from "axios";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";

import { downloadMediaFile, fetchTweetMedia, formatFilename, parseTweetUrl } from "../src/lib/twitter.ts";

test("resolves every supported item at its original resolution and filters images and videos", async (t) => {
  t.mock.method(axios, "get", async () => ({
    data: {
      media_extended: [
        { type: "image", url: "https://pbs.twimg.com/media/first.jpg" },
        { type: "video", url: "https://video.twimg.com/second.mp4" },
        { type: "image", url: "https://pbs.twimg.com/media/third?format=png&name=small" },
        { type: "gif", url: "https://video.twimg.com/fourth.mp4" },
        { type: "unknown", url: "https://example.com/fifth" },
      ],
    },
  }));
  const post = parseTweetUrl("https://mobile.x.com/example/status/123/photo/1");
  const media = await fetchTweetMedia(post, "all");
  assert.deepEqual(media, [
    { kind: "image", url: "https://pbs.twimg.com/media/first?format=jpg&name=orig", extension: "jpg" },
    { kind: "video", url: "https://video.twimg.com/second.mp4", extension: "mp4" },
    { kind: "image", url: "https://pbs.twimg.com/media/third?format=png&name=orig", extension: "png" },
    { kind: "gif", url: "https://video.twimg.com/fourth.mp4", extension: "mp4" },
  ]);
  assert.deepEqual(await fetchTweetMedia(post, "images"), [media[0], media[2]]);
  assert.deepEqual(await fetchTweetMedia(post, "videos"), [media[1], media[3]]);
});

test("formats a filename using the existing placeholders and sanitizes the fallback", () => {
  const vars = { username: "example", tweetId: "123", index: 2, date: "2026-12-07" };
  assert.equal(formatFilename("{date}/{username}_{tweetId}_{index}", vars), "2026-12-07_example_123_2");
  assert.equal(formatFilename("{unknown}", { ...vars, username: "a:b" }), "a_b_123");
});

test("saves images without overwriting files with the same name", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "twitter-media-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  t.mock.method(axios, "get", async (url) => ({ data: Readable.from([url]) }));
  const destination = join(folder, "example_123.png");
  const first = await downloadMediaFile("first", destination);
  const second = await downloadMediaFile("second", destination);
  assert.equal(first, destination);
  assert.equal(second, join(folder, "example_123 (2).png"));
  assert.equal(await readFile(first, "utf8"), "first");
  assert.equal(await readFile(second, "utf8"), "second");
});
