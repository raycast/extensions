import assert from "node:assert/strict";
import { test } from "node:test";
import { editGroups, readGroups, groupScope } from "../src/lib/groups.ts";
import { editRules, readRules } from "../src/lib/rules.ts";

const one = { id: "g1", name: "One", apps: ["com.mail", "com.chat"] };
const two = { id: "g2", name: "Two", apps: ["com.other"] };
const book = { version: 1, groups: [one, two], favoriteId: "g1" };

test("favorites remain explicit across creates, edits, toggles and deletes", () => {
  const first = editGroups(readGroups(), {
    kind: "save",
    name: "  One  ",
    apps: one.apps,
  });
  assert.equal(first.groups[0].name, "One");
  assert.throws(() => groupScope(first, []), /favorite/);
  const pinned = editGroups(first, {
    kind: "favorite",
    group: first.groups[0],
    enabled: true,
  });
  assert.deepEqual(
    groupScope(readGroups(JSON.stringify(pinned)), []),
    one.apps,
  );
  const modified = editGroups(pinned, {
    kind: "save",
    group: pinned.groups[0],
    name: "Different",
    apps: ["com.a"],
  });
  assert.deepEqual(groupScope(modified, []), ["com.a"]);
  assert.equal(modified.favoriteId, pinned.favoriteId);
  assert.equal(
    editGroups(book, { kind: "delete", group: two }).favoriteId,
    "g1",
  );
  assert.equal(
    editGroups(book, { kind: "delete", group: one }).favoriteId,
    undefined,
  );
  assert.equal(
    editGroups(book, { kind: "favorite", group: two, enabled: false })
      .favoriteId,
    "g1",
  );
  assert.equal(
    editGroups(book, { kind: "favorite", group: one, enabled: false })
      .favoriteId,
    undefined,
  );
  assert.throws(
    () => editGroups(book, { kind: "save", name: "oNe", apps: ["com.x"] }),
    /already/,
  );
});

test("malformed groups, invalid selected IDs, invalid version and dangling favorites fail closed", () => {
  for (const raw of [
    "{",
    "null",
    "[]",
    '{"version":3,"groups":[]}',
    JSON.stringify({ ...book, favoriteId: "bad" }),
    JSON.stringify({ ...book, groups: [one, one] }),
    JSON.stringify({ ...book, groups: [one, { ...two, name: "ONE" }] }),
  ])
    assert.throws(() => readGroups(raw));
  for (const invalid of [
    null,
    {},
    { ...one, id: "" },
    { ...one, name: "" },
    { ...one, name: " One " },
    { ...one, name: "ab\ncd" },
    { ...one, apps: [] },
    { ...one, apps: ["com.a", "COM.A"] },
    { ...one, apps: [null] },
    { ...one, apps: ["  com.a"] },
  ]) {
    assert.throws(() =>
      readGroups(JSON.stringify({ version: 1, groups: [invalid] })),
    );
  }
});

test("the saved group, the approved intersection and current rules all constrain a review", () => {
  assert.deepEqual(groupScope(book, [{ identifier: "COM.MAIL" }]), [
    "com.chat",
  ]);
  assert.deepEqual(
    groupScope(book, [{ identifier: "COM.MAIL" }], {
      group: one,
      approved: ["com.mail", "com.third"],
    }),
    [],
  );
  assert.deepEqual(
    groupScope(book, [], { group: one, approved: ["COM.CHAT", "com.third"] }),
    ["com.chat"],
  );
  assert.deepEqual(groupScope(book, [], { group: one, approved: [] }), []);
  for (const snapshot of [
    { ...one, name: "Other" },
    { ...one, id: "deleted" },
    { ...one, apps: ["com.chat"] },
    { ...one, apps: ["com.chat", "com.third"] },
  ]) {
    assert.throws(
      () => groupScope(book, [], { group: snapshot, approved: one.apps }),
      /changed/,
    );
    assert.throws(
      () => editGroups(book, { kind: "delete", group: snapshot }),
      /changed/,
    );
  }
});

test("batch protection extends existing rules without shortening permanent or longer ones", () => {
  const now = new Date(2026, 11, 12, 10),
    longer = +now + 7200000;
  const prior = [
    { identifier: "one" },
    { identifier: "two", until: longer },
    { identifier: "three", until: +now + 1200 },
  ];
  const updated = readRules(
    editRules(prior, ["ONE", "two", "three", "four"], "hour", now),
    +now,
  );
  assert.deepEqual(updated, [
    prior[0],
    prior[1],
    { identifier: "three", until: +now + 3600000 },
    { identifier: "four", until: +now + 3600000 },
  ]);
  const extended = readRules(editRules(updated, ["FOUR"], "always", now), +now);
  assert.equal(extended.at(-1).until, undefined);
  assert.throws(() => editRules(prior, ["one", ""], "tomorrow", now));
  assert.throws(() => editRules(prior, [], "tomorrow", now));
});
