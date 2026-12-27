// Run with: npx tsx src/text.test.ts
import assert from "node:assert/strict";
import { dateSpan, ellipsize, formatDate } from "./text";

assert.equal(ellipsize("Home", 22), "Home");
assert.equal(ellipsize("Neighborhood Meetings", 22), "Neighborhood Meetings"); // 21 characters fit
assert.equal(ellipsize("Neighborhood Meetings and Picnics", 22), "Neighborhood Meetings…");
assert.equal(ellipsize("Neighborhood Meetings and Picnics", 22).length, 22);
// No space left before the "…".
assert.equal(ellipsize("Board meeting prep notes", 14), "Board meeting…");

// The days a timed event covers, for the days between its first and last (en-US dates).
assert.equal(dateSpan(new Date(2026, 8, 10, 21, 0), new Date(2026, 8, 12, 11, 0)), "9/10–9/12");
// Ending at midnight, it isn't listed on the next day, so the range doesn't reach it either.
assert.equal(dateSpan(new Date(2026, 8, 10, 21, 0), new Date(2026, 8, 12, 0, 0)), "9/10–9/11");
assert.equal(dateSpan(new Date(2026, 8, 30, 9, 0), new Date(2026, 9, 2, 17, 0)), "9/30–10/2");
assert.equal(dateSpan(new Date(2026, 11, 30, 20, 0), new Date(2027, 0, 2, 9, 0)), "12/30–1/2");

// formatDate gives what toLocaleDateString / toLocaleTimeString give, formatter reused or not.
const formats: Intl.DateTimeFormatOptions[] = [
  { month: "numeric", day: "numeric" },
  { weekday: "short" },
  { weekday: "long", month: "long", day: "numeric" },
  { month: "long", year: "numeric" },
  { weekday: "long", month: "short", day: "numeric", year: "numeric" },
];
for (let i = 0; i < 400; i += 7) {
  const d = new Date(2026, 0, 1 + i, (i * 5) % 24, (i * 13) % 60);
  for (const f of formats) assert.equal(formatDate(d, f), d.toLocaleDateString(undefined, f));
  assert.equal(
    formatDate(d, { hour: "numeric", minute: "2-digit" }),
    d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
  );
}
assert.equal(formatDate(new Date(2026, 9, 19), { weekday: "short" }), "Mon");

console.log("text: all tests passed");
