import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { getSeasonMatches, getStandings } from "../src/api";

// Shaped like ESPN's answers, trimmed to the fields the extension reads.
const team = (id: string, displayName: string, abbreviation: string) => ({
  id,
  displayName,
  shortDisplayName: displayName,
  abbreviation,
  color: "000000",
});

const event = (id: string, date: string, seasonYear: number, status: string, state: string, scores: [string, string]) => ({
  id,
  date,
  season: { year: seasonYear },
  status: { displayClock: "67'", type: { name: status, state, completed: state === "post" } },
  competitions: [
    {
      venue: { fullName: "RAMS Park", address: { city: "Istanbul" } },
      competitors: [
        { id: "432", homeAway: "home", score: scores[0], form: "WWDWW", team: team("432", "Galatasaray", "GAL") },
        { id: "1895", homeAway: "away", score: scores[1], team: team("1895", "Besiktas", "BES") },
      ],
      details: [
        {
          type: { text: "Goal" },
          clock: { displayValue: "12'" },
          team: { id: "432" },
          scoringPlay: true,
          athletesInvolved: [{ displayName: "Player One" }],
        },
        { type: { text: "Yellow Card" }, clock: { displayValue: "30'" }, team: { id: "1895" }, yellowCard: true },
      ],
    },
  ],
});

const respond = (byUrl: (url: string) => unknown) =>
  mock.method(globalThis, "fetch", async (input: string | URL) => {
    const body = byUrl(String(input));
    return new Response(JSON.stringify(body), { status: 200 });
  });

afterEach(() => mock.restoreAll());

describe("getSeasonMatches", () => {
  it("joins both calendar years, keeps the season's own matches and maps them", async () => {
    respond((url) => {
      if (url.includes("dates=2026")) {
        return {
          events: [
            event("1", "2026-05-20T16:00Z", 2025, "STATUS_FULL_TIME", "post", ["1", "0"]),
            event("2", "2026-12-12T16:00Z", 2026, "STATUS_SECOND_HALF", "in", ["2", "1"]),
          ],
        };
      }
      return { events: [event("3", "2027-01-10T16:00Z", 2026, "STATUS_SCHEDULED", "pre", ["0", "0"])] };
    });

    const matches = await getSeasonMatches(2026);

    assert.deepEqual(
      matches.map((m) => m.id),
      ["2", "3"],
    );
    const [live, scheduled] = matches;
    assert.equal(live.state, "live");
    assert.equal(live.clock, "67'");
    assert.equal(live.home.club.name, "Galatasaray");
    assert.equal(live.away.club.name, "Beşiktaş", "ESPN's ASCII name is replaced with the club's own");
    assert.equal(live.home.score, 2);
    assert.equal(live.home.form, "WWDWW");
    assert.deepEqual(
      live.events.map((e) => e.kind),
      ["goal", "yellow"],
    );
    assert.equal(scheduled.home.score, undefined, "a match yet to start has no score");
  });

  it("survives a match without a score or competitors", async () => {
    const broken = event("5", "2026-12-12T16:00Z", 2026, "STATUS_FULL_TIME", "post", ["0", "0"]);
    (broken.competitions[0].competitors[0] as { score: unknown }).score = null;
    respond(() => ({ events: [broken, { ...broken, id: "6", competitions: [] }] }));

    const matches = await getSeasonMatches(2026);

    assert.deepEqual(
      matches.map((m) => [m.id, m.home.score]),
      [["5", 0]],
    );
  });

  it("reads a postponed match as such", async () => {
    respond(() => ({ events: [event("4", "2026-12-12T16:00Z", 2026, "STATUS_POSTPONED", "post", ["0", "0"])] }));

    const [match] = await getSeasonMatches(2026);

    assert.equal(match.state, "postponed");
  });

  it("explains a failed request", async () => {
    mock.method(globalThis, "fetch", async () => new Response("", { status: 503, statusText: "Service Unavailable" }));

    await assert.rejects(getSeasonMatches(2026), /ESPN answered with 503/);
  });
});

describe("getStandings", () => {
  it("maps the table and its zones", async () => {
    respond(() => ({
      seasons: [
        { year: 2025, displayName: "2025-26" },
        { year: 2026, displayName: "2026-27" },
      ],
      children: [
        {
          standings: {
            season: 2026,
            entries: [
              {
                team: team("1895", "Besiktas", "BES"),
                stats: [
                  { name: "rank", value: 2 },
                  { name: "points", value: 30 },
                ],
              },
              {
                team: team("432", "Galatasaray", "GAL"),
                note: { color: "#81D6AC", description: "Champions League" },
                stats: [
                  { name: "rank", value: 1 },
                  { name: "points", value: 35 },
                  { name: "gamesPlayed", value: 14 },
                  { name: "pointDifferential", displayValue: "+14" },
                ],
              },
            ],
          },
        },
      ],
    }));

    const { season, table, seasons } = await getStandings();

    assert.equal(season.name, "2026–27");
    assert.deepEqual(
      seasons.map((s) => s.year),
      [2026, 2025],
    );
    assert.deepEqual(
      table.map((s) => s.club.name),
      ["Galatasaray", "Beşiktaş"],
    );
    assert.equal(table[0].goalDifference, 14);
    assert.deepEqual(table[0].zone, { label: "Champions League", color: "#81D6AC" });
    assert.equal(table[1].zone, undefined);
  });
});
