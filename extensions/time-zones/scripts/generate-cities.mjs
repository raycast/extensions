import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const GEONAMES = "https://download.geonames.org/export/dump";
const MIN_POPULATION = 500_000;
const OUTPUT = new URL("../src/data/cities.json", import.meta.url);

const workDir = mkdtempSync(join(tmpdir(), "geonames-"));
execFileSync("curl", ["-sSfo", join(workDir, "cities.zip"), `${GEONAMES}/cities15000.zip`]);
execFileSync("curl", ["-sSfo", join(workDir, "countryInfo.txt"), `${GEONAMES}/countryInfo.txt`]);
execFileSync("unzip", ["-q", "-o", join(workDir, "cities.zip"), "-d", workDir]);

function readRows(file) {
  return readFileSync(join(workDir, file), "utf8")
    .split("\n")
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("\t"));
}

const countries = new Map(readRows("countryInfo.txt").map((row) => [row[0], row[4]]));

const places = readRows("cities15000.txt").map((row) => ({
  name: row[1],
  featureCode: row[7],
  country: countries.get(row[8]) ?? "",
  population: Number(row[14]),
  timeZone: row[17],
}));

const largestInTimeZone = new Map();
for (const place of places) {
  if (place.population > (largestInTimeZone.get(place.timeZone)?.population ?? -1)) {
    largestInTimeZone.set(place.timeZone, place);
  }
}

const selected = places.filter(
  (place) =>
    place.population >= MIN_POPULATION ||
    place.featureCode === "PPLC" ||
    largestInTimeZone.get(place.timeZone) === place,
);

const cities = new Map([["UTC", { name: "UTC", country: "", timeZone: "UTC" }]]);
for (const { name, country, timeZone } of selected) {
  const key = `${name}-${country}-${timeZone}`;
  if (!cities.has(key)) {
    cities.set(key, { name, country, timeZone });
  }
}

const sorted = [...cities.values()].sort((a, b) => a.name.localeCompare(b.name) || a.country.localeCompare(b.country));
writeFileSync(OUTPUT, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`Wrote ${sorted.length} cities to ${OUTPUT.pathname}`);
