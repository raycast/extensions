import assert from "node:assert/strict";
import { test } from "node:test";
import { searchSegments } from "../src/search.ts";

const lines = (...texts: string[]) => texts.map((text, i) => ({ start: i * 1000, end: i * 1000 + 1000, text }));
const starts = (segments: ReturnType<typeof lines>, query: string) =>
  searchSegments(segments, query).map(({ start }) => start);

test("finds a phrase in any case, also when it runs over two lines", () => {
  const segments = lines("What is a neural", "network? A Neural Network", "learns", "neural");
  assert.deepEqual(starts(segments, "neural network"), [0, 1000]);
  assert.deepEqual(starts(segments, " NEURAL "), [0, 1000, 3000]);
  assert.deepEqual(starts(segments, "network neural"), []);
});

test("gives the line a match starts in, at the edges of a line too", () => {
  const segments = lines("ab", "ab", "cd");
  assert.deepEqual(starts(segments, "ab"), [0, 1000]);
  assert.deepEqual(starts(segments, "b cd"), [1000]);
  assert.deepEqual(starts(segments, "cd"), [2000]);
});

test("lists a line once, however often it matches", () => {
  assert.deepEqual(starts(lines("no no no", "no"), "no"), [0, 1000]);
});

test("treats symbols as text and matches both kinds of apostrophe", () => {
  const segments = lines("It’s C++ (mostly)", "a/b costs $5.00", "日本語 です");
  assert.deepEqual(starts(segments, "it's c++ (mostly)"), [0]);
  assert.deepEqual(starts(segments, "a/b"), [1000]);
  assert.deepEqual(starts(segments, "$5.00"), [1000]);
  assert.deepEqual(starts(segments, "本語"), [2000]);
  assert.deepEqual(starts(segments, "5x00"), []);
  for (const query of ["-", "\\", "[", "{1}", "^", "|", "&&", "~", "#"]) assert.deepEqual(starts(segments, query), []);
});

test("shows the words around a match", () => {
  const before = "one two three four five six seven eight nine ten";
  const after = "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho";
  const [match] = searchSegments(lines(before, "MATCH", after), "match");
  assert.match(match.text, /^…(\w+ )+MATCH (\w+ ?)+…$/);
  assert.ok(`${before} MATCH ${after}`.includes(match.text.slice(1, -1)));
  assert.equal(searchSegments(lines("just match"), "match")[0].text, "just match");
});

test("finds nothing for an empty search or transcript", () => {
  assert.deepEqual(searchSegments(lines("text"), "  "), []);
  assert.deepEqual(searchSegments([], "text"), []);
});
