import assert from "node:assert/strict";
import { test } from "node:test";
import { convertURL, openURL } from "../src/lib/urls.ts";

test("odd file names survive the trip through a URL", () => {
  const paths = [
    "/Users/me/Screen Recording 2026-09-22 at 10.41.02.mov",
    "/Users/me/Tom & Jerry #1?=100%+.mp4",
    "/Users/me/Zoë/été 🎬.mov",
    "/Users/me/cafe\u0301.mov",
  ];
  const url = convertURL(paths, { id: "discord", name: "Discord" });
  assert.deepEqual(new URL(url).searchParams.getAll("file"), paths);
  assert.equal(new URL(url).searchParams.get("for"), "discord");
  assert.equal(url.includes("+"), false);
});

test("spaces are written as %20", () => {
  assert.equal(openURL(["/a b.mov", "/c.mov"]), "tinyclip://open?file=%2Fa%20b.mov&file=%2Fc.mov");
});

test("a custom size is sent as max", () => {
  assert.equal(convertURL(["/a.mov"], 7.5), "tinyclip://convert?file=%2Fa.mov&max=7.5");
});
