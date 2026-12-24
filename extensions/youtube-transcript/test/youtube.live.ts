// Downloads real transcripts, to check that YouTube still answers the way the extension expects.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as yt from "../src/youtube.ts";

const ID = "aircAruvnKk";

test("live: written captions", async () => {
  const video = await yt.fetchVideo(ID);
  const track = yt.pickTrack(video, ["en"]);
  const text = yt.toText(await yt.fetchSegments(video, track));
  assert.equal(track.generated, false);
  assert.match(text, /^This is a 3\./);
  assert.equal(text.split(/\s+/).length, 3357); // same count as youtube-transcript-api
});

test("live: another language", async () => {
  const video = await yt.fetchVideo(ID);
  const text = yt.toText(await yt.fetchSegments(video, yt.pickTrack(video, ["de"])));
  assert.match(text, /^Das ist eine Drei\./);
});

test("live: auto-generated captions", async () => {
  const video = await yt.fetchVideo("actgZVvs_Jk");
  assert.equal(video.defaultTrack.generated, true);
  assert.ok((await yt.fetchSegments(video, video.defaultTrack)).length > 10);
});

test("live: missing video gives YouTube's reason", async () => {
  await assert.rejects(yt.fetchVideo("xxxxxxxxxxx"), /unavailable/);
});
