import assert from "node:assert/strict";
import { test } from "node:test";
import { describeHandOff, describeVideos, explainEmpty, explainUnreadable } from "../src/lib/describe.ts";
import { formatBytes, formatDuration } from "../src/lib/format.ts";
import { commonServices } from "../src/lib/targets.ts";
import { sortSelection } from "../src/lib/videos.ts";

test("a selection is split into videos and everything else", () => {
  const { videos, others } = sortSelection([
    "/a/clip.MOV",
    "/a/notes.pdf",
    "/a/old.mkv",
    "/a/folder.mov/",
    "/a/README",
  ]);
  assert.deepEqual(videos, ["/a/clip.MOV", "/a/old.mkv"]);
  assert.deepEqual(others, ["/a/notes.pdf", "/a/folder.mov/", "/a/README"]);
});

test("an empty selection is explained", () => {
  assert.equal(explainEmpty(sortSelection(["/a/clip.mov", "/a/notes.pdf"])), undefined);
  assert.equal(explainEmpty(sortSelection([]))?.title, "No video selected");
  assert.equal(explainEmpty(sortSelection(["/a/notes.pdf"]))?.title, "notes.pdf isn't a video");
  assert.equal(explainEmpty(sortSelection(["/a/Trip/"]))?.title, "Trip isn't a video");
  assert.equal(explainEmpty(sortSelection(["/a.pdf", "/b.pdf"]))?.title, "None of the selected files are videos");
});

test("unreadable videos keep the helper's messages", () => {
  const problem = { path: "/a/old.mkv", message: "Not supported." };
  assert.deepEqual(explainUnreadable([problem]), { title: "Can't read old.mkv", message: "Not supported." });
  const two = explainUnreadable([problem, { path: "/a/b.avi", message: "Broken." }]);
  assert.equal(two.message, "old.mkv: Not supported.\nb.avi: Broken.");
});

test("the heading adds up several videos", () => {
  const one = sortSelection(["/a/clip.mov"], true);
  const two = sortSelection(["/a/clip.mov", "/a/b.mov"]);
  const videos = two.videos.map((path) => ({ path, name: path, bytes: 60_000_000, duration: 45 }));
  assert.deepEqual(describeVideos(one), { title: "clip.mov" });
  assert.deepEqual(describeVideos(one, { videos: videos.slice(1), problems: [], destinations: [] }), {
    title: "clip.mov",
    subtitle: "60 MB, 0:45, from the clipboard",
  });
  assert.deepEqual(describeVideos(two, { videos, problems: [], destinations: [] }), {
    title: "2 videos",
    subtitle: "120 MB, 1:30",
  });
});

test("confirmations say what was sent, where, and what was left out", () => {
  const { email, whatsapp } = commonServices;
  assert.equal(describeHandOff(sortSelection(["/a.mov"]), whatsapp), "Sent video to TinyClip for WhatsApp");
  assert.equal(
    describeHandOff(sortSelection(["/a.mov", "/b.mov"]), 7.5),
    "Sent 2 videos to TinyClip to get under 7.5 MB",
  );
  assert.equal(describeHandOff(sortSelection(["/a.mov"], true), email), "Sent copied video to TinyClip for Email");
  assert.equal(
    describeHandOff(sortSelection(["/a.mov", "/b.pdf"]), email),
    "Sent video to TinyClip for Email, skipped 1 that isn't a video",
  );
  assert.match(describeHandOff(sortSelection(["/a.mov", "/b.pdf", "/c"]), email), /skipped 2 that aren't videos$/);
});

test("sizes and lengths", () => {
  assert.equal(formatBytes(4_240_000), "4.2 MB");
  assert.equal(formatBytes(121_259_017), "121 MB");
  assert.equal(formatBytes(1_250_000_000), "1.3 GB");
  assert.equal(formatDuration(9.9), "0:09");
  assert.equal(formatDuration(3725), "1:02:05");
});
