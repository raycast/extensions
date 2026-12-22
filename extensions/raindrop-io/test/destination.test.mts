import assert from "node:assert/strict";
import test from "node:test";
import { bookmarkDestination, savedDestination } from "../src/helpers/bookmarkDestination.ts";

const collections = [{ value: 42, label: "Work" }];
test("fresh, disabled, missing and special destinations use Unsorted", () => {
  for (const value of [undefined, "0", "-1", "-2", "78"]) {
    assert.equal(bookmarkDestination(collections, value), "-1");
  }
  assert.equal(bookmarkDestination([], "42"), "-1");
  assert.equal(bookmarkDestination(collections, "42"), "42");
  assert.equal(bookmarkDestination(collections, "42", "23"), "23");
});

test("successful saves use the actual collection including inline creation", async () => {
  const saved = Response.json({ result: true, items: [{ collection: { $id: 42 } }] });
  assert.equal(await savedDestination(saved, "-2"), "42");
  assert.equal(await savedDestination(Response.json({ result: true }), "-1"), "-1");
  assert.equal(await savedDestination(Response.json({ result: true }), "-2"), undefined);
});

test("failed saves cannot supply a new destination", async () => {
  await assert.rejects(savedDestination(new Response(null, { status: 403 }), "42"));
  await assert.rejects(savedDestination(Response.json({ result: false }), "42"));
});
