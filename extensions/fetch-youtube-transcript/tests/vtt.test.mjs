import assert from "node:assert/strict";
import test from "node:test";
import { processVttContent } from "../src/vtt.ts";

test("keeps spoken numbers, skips cue IDs and removes repeated rolling captions", () => {
  const captions = [
    "WEBVTT",
    "Kind: captions",
    "Language: zh-Hant",
    "",
    "1",
    "00:00:04.280 --> 00:00:06.830 align:start position:0%",
    " ",
    "今天<00:00:05.000><c>是</c>",
    "",
    "2",
    "00:06.830 --> 00:08.350",
    "今天是",
    "2026",
  ];
  assert.equal(processVttContent(captions.join("\r\n")), "今天是 2026");
});

test("a header without captions yields no transcript", () => {
  assert.equal(processVttContent("WEBVTT\nKind: captions\nLanguage: en\n"), "");
});
