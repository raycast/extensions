import test from "node:test";
import assert from "node:assert/strict";
import { rank } from "../src/rank.ts";

test("search surfaces each kind without losing matches or moving pins", () => {
  const songs = Array.from({ length: 40 }, (_, i) => ({
    kind: "song",
    title: "Air " + i,
  }));
  const pins = [{ kind: "playlist", title: "Air Mix", pinned: true }];
  const artist = { kind: "artist", title: "Air" };
  const album = { kind: "album", title: "New Air" };
  const hits = [...pins, ...songs, album, artist];
  assert.deepEqual(rank(hits, "air", "all"), [
    ...pins,
    artist,
    songs[0],
    album,
    ...songs.slice(1),
  ]);
  assert.deepEqual(rank(hits, "air", "album"), [album]);
  assert.deepEqual(rank(hits, "", "all"), hits);
});
