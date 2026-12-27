// Run with: npx tsx src/scope.test.ts
import assert from "node:assert/strict";
import { idsForArg, scopeIsValid, scopeToArg, storedScope } from "./scope";

const sets = [{ id: "s1", name: "Work", calendarIds: ["b", "a"] }];
const calendars = [{ id: "a" }, { id: "b" }] as Parameters<typeof scopeIsValid>[2];

// The choice as Navigate Calendar stores it; anything that doesn't read is all calendars
assert.equal(storedScope('"set:s1"'), "set:s1");
assert.equal(storedScope(undefined), "all");
assert.equal(storedScope("not json"), "all");
assert.equal(storedScope("{}"), "all");

// Which calendars each choice means; undefined is every calendar
assert.deepEqual(idsForArg(scopeToArg("set:s1", sets)), ["a", "b"]);
assert.deepEqual(idsForArg(scopeToArg("cal:b", sets)), ["b"]);
assert.equal(idsForArg(scopeToArg("all", sets)), undefined);
// A deleted set is every calendar, never none
assert.equal(idsForArg(scopeToArg("set:gone", sets)), undefined);

assert.equal(scopeIsValid("set:s1", sets, calendars), true);
assert.equal(scopeIsValid("set:gone", sets, calendars), false);
assert.equal(scopeIsValid("cal:gone", sets, calendars), false);
// Until the lists load, the stored choice stands
assert.equal(scopeIsValid("set:gone"), true);
assert.equal(scopeIsValid("cal:gone"), true);
assert.equal(scopeIsValid("nonsense", sets, calendars), false);

console.log("scope: all tests passed");
