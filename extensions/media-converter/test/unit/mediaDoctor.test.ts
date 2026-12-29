import { it } from "node:test";
import assert from "node:assert/strict";
import { diagnose } from "../../src/utils/mediaDoctor";
import { parseMediaInspection } from "../../src/utils/mediaProbe";

function check(log: string, name = "example.mp4") {
  return diagnose(parseMediaInspection(log, name), log);
}

const h264 = "Stream #0:0: Video: h264, yuv420p, 640x360";
const audio = "Stream #0:1: Audio: aac, 48000 Hz, stereo";

it("distinguishes a missing movie index from an unknown file", () => {
  assert.match(check("moov atom not found").title, /index/);
  assert.equal(check("invalid file").level, "problem");
  assert.match(check("Permission denied").title, /Access/);
});

it("reports a missing audio track as a tip only for video containers", () => {
  assert.equal(check(h264).level, "tip");
  assert.equal(check(h264, "photo.jpg").level, "ok");
  assert.equal(check(audio, "music.m4a").level, "ok");
});

it("does not confuse compatibility advice with file damage", () => {
  assert.equal(check(h264 + "\n" + audio).level, "ok");
  assert.equal(check(h264.replace("h264", "hevc") + "\n" + audio).level, "tip");
  assert.match(check(h264 + "\n[mov] partial file").title, /damaged/);
});

it("gives decoder issues priority over playback tips", () => {
  assert.match(check(h264 + "\nCould not find codec parameters").title, /track/);
});
