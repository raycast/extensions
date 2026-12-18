import assert from "node:assert/strict";
import test from "node:test";
import { parseTrending, repositoryBoard } from "../src/trending.ts";

const first = '<article><h2><a href="/org/first">first</a></h2></article>';
const second = '<article><h2><a href="/org/second">second</a></h2></article>';
const third = `<article><h2><a href="/org/third">third</a></h2>
  <p>100 stars today</p>
  <a href="/org/third/stargazers">1,200</a><span>42 stars today</span></article>`;

test("a filtered provider snapshot cannot remove or renumber GitHub rows", () => {
  const daily = parseTrending(`<html>${first}${second}${third}</html>`, 123);
  const picks = [
    { ...daily[2], rank: 4, activity: "old", summary: "Reviewed" },
  ];
  const board = repositoryBoard(daily, [], picks);
  assert.deepEqual(
    board.map((s) => [s.title, s.rank]),
    [
      ["org/first", 1],
      ["org/second", 2],
      ["org/third", 3],
    ],
  );
  assert.equal(board[2].activity, "1,200 stars · 42 stars today");
  assert.equal(board[2].summary, "Reviewed");
  assert.equal(board[2].url, "https://github.com/org/third");
});

test("a broken middle row falls back to the intact chart or unranked picks", () => {
  assert.throws(() =>
    parseTrending(`<html>${first}<article></article>${third}</html>`, 123),
  );
  const prior = parseTrending(`<html>${first}${second}${third}</html>`, 123);
  const cached = repositoryBoard(undefined, prior, [prior[0]]);
  assert.deepEqual(
    cached.map((s) => s.rank),
    [1, 2, 3],
  );
  assert.ok(cached.every((s) => s.stale && s.sourceChecked === 123));
  const [pick] = repositoryBoard(undefined, [], [prior[2]]);
  assert.equal(pick.rank, undefined);
  assert.equal(pick.partial, true);
});
