import assert from "node:assert/strict";
import { test } from "node:test";
import { adoptLegacyOffice } from "../src/lib/legacy-offices.ts";

const hash = (value: string, prefix: string) => `${prefix}${value}`;

function row(id: string, extra: Record<string, string> = {}) {
  return { id, lifecycle: "active" as const, lifecycleUpdatedAt: "t", hidden: false, raw: extra };
}

function makeDb() {
  return {
    version: 1 as const,
    offices: {
      Oslo: { Ada: { ...row("1", { workspaceId: "2263" }), hidden: true }, Bo: row("2", { workspaceId: "2263" }) },
      TRE: { Cy: row("3"), Di: row("4") },
    },
    overrides: {
      ignoreNormalizedNames: [],
      canonicalMappings: { "Oslo:Ada": "canon_Oslo:1" },
      displayNames: { "canon_Oslo:2": "Bob" },
    },
    previousNames: { "canon_Oslo:1": ["Adda"] },
    snapshot: { "canon_Oslo:1": { displayName: "Ada", memberships: ["Oslo:1"] } },
    refreshedAt: { Oslo: "x" },
    lastActiveOffice: "Oslo",
  };
}

test("renames by workspace id and moves everything keyed on the old name", () => {
  const db = makeDb();
  const old = adoptLegacyOffice(db, { name: "TRY Dig", id: "2263" }, ["1", "2"], ["Tre"], hash);
  assert.equal(old, "Oslo");
  assert.deepEqual(Object.keys(db.offices).sort(), ["TRE", "TRY Dig"]);
  assert.equal(db.offices["TRY Dig"].Ada.hidden, true);
  assert.equal(db.lastActiveOffice, "TRY Dig");
  assert.deepEqual(Object.keys(db.refreshedAt), ["TRY Dig"]);
  assert.deepEqual(db.overrides.canonicalMappings, { "TRY Dig:Ada": "canon_TRY Dig:1" });
  assert.deepEqual(db.overrides.displayNames, { "canon_TRY Dig:2": "Bob" });
  assert.deepEqual(db.previousNames, { "canon_TRY Dig:1": ["Adda"] });
  assert.deepEqual(db.snapshot, { "canon_TRY Dig:1": { displayName: "Ada", memberships: ["TRY Dig:1"] } });
});

test("renames by user id overlap when rows have no workspace id", () => {
  const db = makeDb();
  assert.equal(adoptLegacyOffice(db, { name: "Tre", id: "10480" }, ["3", "4", "5"], ["TRY Dig"], hash), "TRE");
  assert.ok(db.offices["Tre"]);
  assert.equal(db.offices["TRE"], undefined);
});

test("does nothing when the office already has rows, or nothing matches", () => {
  const db = makeDb();
  assert.equal(adoptLegacyOffice(db, { name: "Oslo", id: "2263" }, ["1"], [], hash), undefined);
  assert.equal(adoptLegacyOffice(db, { name: "Elsewhere", id: "9" }, ["99"], [], hash), undefined);
  assert.deepEqual(Object.keys(db.offices).sort(), ["Oslo", "TRE"]);
});

test("does not take a key that is another current office", () => {
  const db = makeDb();
  assert.equal(adoptLegacyOffice(db, { name: "TRY Dig", id: "2263" }, ["1", "2"], ["Oslo"], hash), undefined);
});

test("still adopts when many legacy rows are people who left", () => {
  const db = makeDb();
  const rows: Record<string, ReturnType<typeof row>> = {};
  for (let i = 0; i < 8; i++) rows[`Active ${i}`] = row(String(100 + i));
  for (let i = 0; i < 12; i++) rows[`Gone ${i}`] = { ...row(String(200 + i)), lifecycle: "left" as never };
  rows["Active 0"].hidden = true;
  (db.offices as Record<string, unknown>).Legacy = rows;
  const fetched = Array.from({ length: 8 }, (_, i) => String(100 + i));
  assert.equal(adoptLegacyOffice(db, { name: "Tre", id: "10480" }, fetched, ["TRY Dig"], hash), "Legacy");
  assert.equal((db.offices as never as Record<string, typeof rows>).Tre["Active 0"].hidden, true);
});

test("adopts into an office that already has rows, keeping hidden flags and merges", () => {
  const db = makeDb();
  const offices = db.offices as unknown as Record<string, Record<string, ReturnType<typeof row>>>;
  offices["Tre"] = { Cy: row("3"), New: row("5") };
  (db.overrides.canonicalMappings as Record<string, string>)["TRE:Cy"] = "canon_x";
  offices.TRE.Cy.hidden = true;
  assert.equal(adoptLegacyOffice(db, { name: "Tre", id: "10480" }, ["3", "5"], ["TRY Dig"], hash), "TRE");
  assert.equal(offices.TRE, undefined);
  assert.equal(offices.Tre.Cy.hidden, true);
  assert.ok(offices.Tre.New);
  assert.ok(offices.Tre.Di, "legacy row for someone no longer listed is kept");
  assert.equal(db.overrides.canonicalMappings["Tre:Cy"], "canon_x");
});

test("re-keying keeps records already under the new ID: aliases are joined, names and snapshots kept", () => {
  const db = makeDb();
  const offices = db.offices as unknown as Record<string, Record<string, ReturnType<typeof row>>>;
  offices["TRY Dig"] = { Ada: row("1", { workspaceId: "2263" }) };
  const previousNames = db.previousNames as Record<string, string[]>;
  const displayNames = db.overrides.displayNames as Record<string, string>;
  const snapshot = db.snapshot as Record<string, { displayName: string; memberships: string[] }>;
  previousNames["canon_TRY Dig:1"] = ["Ada L."];
  displayNames["canon_TRY Dig:2"] = "Bobby";
  snapshot["canon_TRY Dig:1"] = { displayName: "Ada Lovelace", memberships: ["TRY Dig:1"] };

  assert.equal(adoptLegacyOffice(db, { name: "TRY Dig", id: "2263" }, ["1", "2"], ["Tre"], hash), "Oslo");
  assert.deepEqual(db.previousNames, { "canon_TRY Dig:1": ["Ada L.", "Adda"] });
  assert.deepEqual(db.overrides.displayNames, { "canon_TRY Dig:2": "Bobby" });
  assert.deepEqual(db.snapshot, {
    "canon_TRY Dig:1": { displayName: "Ada Lovelace", memberships: ["TRY Dig:1"] },
  });
});
