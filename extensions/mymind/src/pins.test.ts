import assert from "node:assert/strict";
import test from "node:test";
import { parsePins, resolvePins } from "./pins";
import { MyMindObjectSchema } from "./types";

function object(id: string, deleted?: string) {
  const date = "2026-01-01T00:00:00Z";
  return MyMindObjectSchema.parse({ id, deleted, created: date, modified: date, bumped: date });
}

test("resolves one batch in saved order including position zero, skipping missing and deleted items", async () => {
  const pins = parsePins([
    { objectId: "last", position: 4 },
    { objectId: "gone", position: 1 },
    { objectId: "first", position: 0 },
    { objectId: "deleted", position: 2 },
  ]);
  const objects = await resolvePins(pins, async (query) => {
    assert.deepEqual(query, { ids: ["first", "gone", "deleted", "last"], limit: 4 });
    return [object("last"), object("deleted", "2026-02-01"), object("first")];
  });
  assert.deepEqual(
    objects.map((item) => item.id),
    ["first", "last"],
  );
  assert.equal(pins.length, 4);
});

test("empty pins never request the full library", async () => {
  assert.deepEqual(await resolvePins(parsePins([]), () => assert.fail("unexpected request")), []);
});

test("malformed pins and failed object requests do not look like an empty list", async () => {
  assert.throws(() => parsePins({}));
  assert.throws(() => parsePins([{ objectId: "item", position: -1 }]));
  await assert.rejects(
    resolvePins([{ objectId: "item", position: 1 }], async () => {
      throw new Error("offline");
    }),
    /offline/,
  );
});
