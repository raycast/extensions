import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createAirlineIndex, search, type Airline } from "../src/search.ts";

const { airlines }: { airlines: Airline[] } = JSON.parse(
  readFileSync(new URL("../assets/airlines.json", import.meta.url), "utf8"),
);
const index = createAirlineIndex(airlines);

// Exercise the shipped data, not a separate fixture that can drift from it.
test("shared IATA codes rank the best-known active airline first", () => {
  assert.equal(search(index, "lh")[0].name, "Lufthansa");
  assert.equal(search(index, "U2")[0].name, "easyJet");
});

test("defunct holders of a code rank after active ones", () => {
  const matches = search(index, "BA").filter(({ iata }) => iata === "BA");
  assert.equal(matches[0].name, "British Airways");
  const firstDefunct = matches.findIndex(({ defunct }) => defunct);
  assert.ok(firstDefunct > 0);
  assert.ok(matches.slice(firstDefunct).every(({ defunct }) => defunct));
});

test("airline names, ICAO codes, and callsigns resolve to IATA codes", () => {
  assert.equal(search(index, "JetBlue")[0].iata, "B6");
  assert.equal(search(index, "DLH")[0].iata, "LH");
  assert.equal(search(index, "speedbird")[0].iata, "BA");
});

test("blank search exposes the whole bundle; unknown searches are empty", () => {
  assert.deepEqual(search(index, "  "), airlines);
  assert.deepEqual(search(index, "no-such-airline-987654321"), []);
});
