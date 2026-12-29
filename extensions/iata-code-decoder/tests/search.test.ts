import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { airportStatus, createAirportIndex, search, type Airport } from "../src/search.ts";

const { airports }: { airports: Airport[] } = JSON.parse(
  readFileSync(new URL("../assets/airports.json", import.meta.url), "utf8"),
);
const index = createAirportIndex(airports);

// Exercise the shipped data, not a separate fixture that can drift from it.
test("IATA lookup is case-insensitive and ranks the exact code first", () => {
  const [airport] = search(index, "  lHr  ");
  assert.equal(airport.iata, "LHR");
  assert.match(airport.name, /Heathrow/);
});

test("airport names resolve back to their IATA codes", () => {
  assert.equal(search(index, "John F. Kennedy")[0].iata, "JFK");
  assert.equal(search(index, "Frankfurt Main")[0].iata, "FRA");
  assert.equal(search(index, "Charles de Gaulle")[0].iata, "CDG");
  assert.equal(search(index, "Kennedy")[0].iata, "JFK");
});

test("accented aliases and punctuation match without accents", () => {
  for (const query of ["München", "munchen", "Franz Josef Strauß", "franz josef strauss"]) {
    assert.ok(
      search(index, query).some(({ iata }) => iata === "MUC"),
      query,
    );
  }
});

test("letters without a decomposed accent fold to their base letters", () => {
  for (const [query, iata] of [
    ["kobenhavn", "CPH"],
    ["København", "CPH"],
    ["lodz", "LCJ"],
    ["Łódź", "LCJ"],
  ]) {
    assert.ok(
      search(index, query).some((airport) => airport.iata === iata),
      query,
    );
  }
});

test("complete city words outrank longer prefixes even at larger airports", () => {
  assert.equal(search(index, "Jakar")[0].iata, "BUT");
  assert.equal(search(index, "Livingston")[0].iata, "LVM");
  assert.equal(search(index, "St. Peter")[0].iata, "JER");
});

test("city searches list major airports before small namesakes", () => {
  const top = (query: string, count: number) =>
    search(index, query)
      .slice(0, count)
      .map(({ iata }) => iata);
  assert.ok(top("paris", 3).includes("CDG"));
  assert.ok(top("new york", 2).includes("JFK"));
  assert.ok(top("london", 5).includes("LHR"));
  assert.ok(!top("london", 5).includes("ELS"), "East London ranks after London");
  assert.ok(top("milan", 2).includes("MXP"));
});

test("closed and unfinished airports are labelled and ranked after open ones", () => {
  const byCode = (iata: string) => airports.find((airport) => airport.iata === iata)!;
  assert.equal(airportStatus(byCode("NLV")), "Closed");
  assert.equal(airportStatus(byCode("LTH")), "Under Construction");
  assert.equal(airportStatus(byCode("LHR")), undefined);
  const matches = search(index, "lon").map(({ iata }) => iata);
  assert.deepEqual(
    matches.filter((iata) => iata === "LTN" || iata === "LTH"),
    ["LTN", "LTH"],
  );
});

test("multi-word city and country queries require every token in any order", () => {
  const matches = search(index, "francisco united states");
  assert.ok(matches.some(({ iata }) => iata === "SFO"));
  assert.ok(matches.every(({ countryCode }) => countryCode === "US"));
  assert.deepEqual(search(index, "states francisco united"), matches);
  assert.deepEqual(search(index, "heathrow germany"), []);
});

test("blank search exposes the whole bundle; unknown searches are empty", () => {
  assert.deepEqual(search(index, "   "), airports);
  assert.deepEqual(search(index, "no-such-airport-987654321"), []);
});

test("ICAO lookup also resolves its airport", () => {
  assert.equal(search(index, "KJFK")[0].iata, "JFK");
});
