import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ANY_CLUB,
  formatRoundDates,
  getCurrentRound,
  getLastMatches,
  getNextMatch,
  getPointsProgress,
  groupIntoRounds,
  resultFor,
} from "../src/lib/match";
import { Club, Match, MatchState } from "../src/types";

const club = (id: string): Club => ({ id, name: id, shortName: id, abbreviation: id.toUpperCase(), logo: "" });

let nextId = 0;
const match = (
  home: string,
  away: string,
  kickoff: string,
  state: MatchState = "scheduled",
  score?: [number, number],
): Match => ({
  id: String(++nextId),
  kickoff: new Date(kickoff),
  hasKickoffTime: true,
  state,
  clock: "",
  home: { club: club(home), score: score?.[0], winner: false },
  away: { club: club(away), score: score?.[1], winner: false },
  events: [],
  url: "",
});

describe("groupIntoRounds", () => {
  it("keeps a weekend's matches together and splits at a long gap", () => {
    const rounds = groupIntoRounds([
      match("a", "b", "2026-12-11T17:00Z"),
      match("c", "d", "2026-12-12T16:00Z"),
      match("e", "f", "2026-12-14T17:00Z"),
      match("a", "c", "2026-12-19T16:00Z"),
    ]);

    assert.deepEqual(
      rounds.map((r) => r.matches.length),
      [3, 1],
    );
  });

  it("starts a new round when a club plays again, even the next day", () => {
    const rounds = groupIntoRounds([
      match("a", "b", "2026-12-14T17:00Z"),
      match("a", "c", "2026-12-15T17:00Z"),
      match("d", "e", "2026-12-15T19:00Z"),
    ]);

    assert.deepEqual(
      rounds.map((r) => r.matches.map((m) => m.home.club.id)),
      [["a"], ["a", "d"]],
    );
  });
});

describe("getCurrentRound", () => {
  const rounds = groupIntoRounds([
    match("a", "b", "2026-12-06T16:00Z", "finished", [1, 0]),
    match("a", "c", "2026-12-12T16:00Z"),
    match("b", "d", "2026-12-13T16:00Z"),
  ]);

  it("keeps the round just played for a while before the next starts", () => {
    assert.equal(getCurrentRound(rounds, new Date("2026-12-06T22:00Z")), rounds[0]);
  });

  it("moves on to the next round once the last one is a day old", () => {
    assert.equal(getCurrentRound(rounds, new Date("2026-12-09T12:00Z")), rounds[1]);
  });

  it("falls back on the last round between seasons", () => {
    const finished = groupIntoRounds([match("a", "b", "2026-05-20T16:00Z", "finished", [0, 0])]);
    assert.equal(getCurrentRound(finished, new Date("2026-07-01T00:00Z")), finished[0]);
  });
});

describe("getNextMatch", () => {
  const matches = [
    match("a", "b", "2026-12-06T16:00Z", "finished", [2, 2]),
    match("c", "a", "2026-12-12T16:00Z", "postponed"),
    match("d", "a", "2026-12-19T16:00Z"),
    match("b", "c", "2026-12-18T16:00Z", "live", [0, 1]),
  ];

  it("skips finished and postponed matches", () => {
    assert.equal(getNextMatch(matches, "a")?.home.club.id, "d");
  });

  it("puts a match in play before ones to come", () => {
    assert.equal(getNextMatch(matches, ANY_CLUB)?.state, "live");
  });
});

describe("results and points", () => {
  const matches = [
    match("a", "b", "2026-08-15T16:00Z", "finished", [2, 0]),
    match("b", "a", "2026-08-22T16:00Z", "finished", [1, 1]),
    match("a", "c", "2026-08-29T16:00Z", "finished", [0, 3]),
    match("c", "a", "2026-09-05T16:00Z"),
  ];

  it("reads results from either side", () => {
    assert.deepEqual(
      matches.slice(0, 3).map((m) => resultFor(m, "a")),
      ["W", "D", "L"],
    );
    assert.equal(resultFor(matches[0], "b"), "L");
    assert.equal(resultFor(matches[3], "a"), undefined);
  });

  it("adds up each club's points match by match", () => {
    const progress = getPointsProgress(matches);
    assert.deepEqual(
      progress.get("a")?.map((p) => p.points),
      [3, 4, 4],
    );
    assert.deepEqual(
      progress.get("c")?.map((p) => p.points),
      [3],
    );
  });

  it("lists the last finished matches oldest first", () => {
    assert.deepEqual(
      getLastMatches(matches, "a", 2).map((m) => resultFor(m, "a")),
      ["D", "L"],
    );
  });
});

describe("formatRoundDates", () => {
  const round = (start: string, end: string) => ({
    id: "r",
    start: new Date(start),
    end: new Date(end),
    matches: [],
  });

  it("names a round by its dates", () => {
    assert.equal(formatRoundDates(round("2026-12-11T17:00", "2026-12-14T17:00")), "11–14 Dec");
    assert.equal(formatRoundDates(round("2027-01-30T17:00", "2027-02-02T17:00")), "30 Jan – 2 Feb");
  });
});
