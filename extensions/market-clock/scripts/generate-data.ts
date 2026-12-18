/**
 * Writes data/holidays.json from the rules in holiday-rules.ts.
 *
 * The extension downloads data/*.json from the repository's main branch, so a holiday fix
 * reaches every user as soon as it is merged, without a new extension release.
 *
 * Run: npm run generate-data
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CALENDARS } from "./holiday-rules.ts";

const FIRST_YEAR = 2026;
const LAST_YEAR = 2028;

const years: number[] = [];
for (let year = FIRST_YEAR; year <= LAST_YEAR; year++) years.push(year);

const calendars: Record<string, unknown> = {};
for (const [id, calendar] of Object.entries(CALENDARS)) {
  const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);
  const holidays = years.flatMap((year) => calendar.holidays(year));
  // Remove duplicates produced when two rules land on the same day.
  const unique = [...new Map(holidays.map((holiday) => [holiday.date, holiday])).values()].sort(byDate);
  const earlyCloses = years.flatMap((year) => calendar.earlyCloses?.(year) ?? []).sort(byDate);
  calendars[id] = {
    completeYears: calendar.completeYears === "all" ? years : calendar.completeYears.filter((y) => years.includes(y)),
    holidays: unique,
    earlyCloses,
  };
}

const output = {
  version: 2,
  generatedAt: new Date().toISOString().slice(0, 10),
  years,
  calendars,
};

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
writeFileSync(join(root, "data", "holidays.json"), JSON.stringify(output, null, 2) + "\n");
console.log(`Wrote data/holidays.json for ${years.join(", ")} (${Object.keys(calendars).length} calendars)`);
