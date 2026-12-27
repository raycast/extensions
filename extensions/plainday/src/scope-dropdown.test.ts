// Run with: npx tsx src/scope-dropdown.test.ts
import assert from "node:assert/strict";
import { scopeItemTitle } from "./scope-dropdown";

// The chosen scope names the month you're on; the rest of the menu keeps its plain names.
assert.equal(scopeItemTitle("Weekdays", true, "Oct 2026"), "Weekdays · Oct 2026");
assert.equal(scopeItemTitle("All Calendars", true, "Jan 2027"), "All Calendars · Jan 2027");
assert.equal(scopeItemTitle("Work", false, "Oct 2026"), "Work");
// No month to show (nothing selected yet): just the name.
assert.equal(scopeItemTitle("Weekdays", true, ""), "Weekdays");

console.log("scope-dropdown: all tests passed");
