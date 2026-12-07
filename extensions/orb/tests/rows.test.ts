import assert from "node:assert/strict";
import test from "node:test";
import { markdownLink, spaceRows } from "../src/orb.ts";

const space = (id: string, ids: string[], titles: (string | null)[], urls: (string | null)[], idsAfter = ids) => ({
  id,
  name: id.toUpperCase(),
  ids,
  titles,
  urls,
  idsAfter,
});
const listed = (spaces: ReturnType<typeof space>[], idsAfter = spaces.map((s) => s.id)) =>
  JSON.stringify({ current: spaces[0]?.id, spaces, idsAfter });

test("a tab with no URL is left out and a tab with no title shows its URL", () => {
  const rows = spaceRows(
    listed([space("a", ["1", "2", "3", "4"], ["No entry", "Empty URL", "", null], [null, "", "https://x.example/", "https://y.example/"])]),
  );
  assert.deepEqual(rows[0].tabs, [
    { spaceId: "a", spaceName: "A", id: "3", title: "https://x.example/", url: "https://x.example/" },
    { spaceId: "a", spaceName: "A", id: "4", title: "https://y.example/", url: "https://y.example/" },
  ]);
});

test("a Space whose lists differ in length lists no tabs, and the other Spaces keep theirs", () => {
  const rows = spaceRows(listed([space("a", ["1", "2"], ["One"], ["https://one.example/", "https://two.example/"]), space("b", ["3"], ["Three"], ["https://three.example/"])]));
  assert.deepEqual(
    rows.map((s) => [s.id, s.current, s.tabs.length]),
    [
      ["a", true, 0],
      ["b", false, 1],
    ],
  );
});

test("Spaces that change between the first and last read are all dropped rather than mismatched", () => {
  assert.deepEqual(spaceRows(listed([space("a", [], [], []), space("b", [], [], [])], ["b", "a"])), []);
});

test("a Markdown link escapes brackets in the title and parentheses and spaces in the URL, and falls back to the URL as text", () => {
  assert.equal(markdownLink({ title: "A [b] c", url: "https://x.example/a_(b) c" }), "[A \\[b\\] c](https://x.example/a_%28b%29%20c)");
  assert.equal(markdownLink({ title: null, url: "https://y.example/" }), "[https://y.example/](https://y.example/)");
});
