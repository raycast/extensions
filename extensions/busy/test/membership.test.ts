import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseMembership, pickDefaultOfficeId } from "../src/lib/membership.ts";

test("pickDefaultOfficeId: a single office is the default", () => {
  assert.equal(pickDefaultOfficeId(["1"]), "1");
});

test("pickDefaultOfficeId: keeps the saved office when it is in the list", () => {
  assert.equal(pickDefaultOfficeId(["1", "2", "3"], "2", "3"), "2");
});

test("pickDefaultOfficeId: falls back to the active office when the saved one is gone", () => {
  assert.equal(pickDefaultOfficeId(["1", "2", "3"], "9", "3"), "3");
});

test("pickDefaultOfficeId: falls back to the first office with no saved and no active", () => {
  assert.equal(pickDefaultOfficeId(["1", "2", "3"]), "1");
  assert.equal(pickDefaultOfficeId(["1", "2", "3"], undefined, "9"), "1");
});

test("pickDefaultOfficeId: no offices gives undefined", () => {
  assert.equal(pickDefaultOfficeId([], "1", "1"), undefined);
});

const A = { officeId: "A", active: true };
const B = { officeId: "B", active: true };

test("chooseMembership: prefers the default office", () => {
  assert.equal(chooseMembership([A, B], "B", "A"), B);
});

test("chooseMembership: uses the active office when the person is not in the default office", () => {
  assert.equal(chooseMembership([A, B], "C", "A"), A);
  assert.equal(chooseMembership([B, A], undefined, "A"), A);
});

test("chooseMembership: takes the first when neither default nor active match", () => {
  assert.equal(chooseMembership([B, A]), B);
  assert.equal(chooseMembership([B, A], "X", "Y"), B);
});

test("chooseMembership: skips a non-active membership in the default office", () => {
  const inactiveB = { officeId: "B", active: false };
  assert.equal(chooseMembership([A, inactiveB], "B"), A);
});

test("chooseMembership: with all memberships inactive, still honours the default office", () => {
  const inactiveA = { officeId: "A", active: false };
  const inactiveB = { officeId: "B", active: false };
  assert.equal(chooseMembership([inactiveA, inactiveB], "B", "A"), inactiveB);
});
