import test from "node:test";
import assert from "node:assert/strict";
import { choosePersona, findPersona, hasUsableSelection } from "../utils/rewrite.ts";

const personas = [
  { personaId: "p-work", name: "Work Email" },
  { personaId: "p-casual", name: "Casual" },
  { personaId: "p-casual-2", name: "Casual Slack" },
  { personaId: "b-pro", name: "Professional", isBuiltIn: true },
];

test("findPersona matches by id, then case-insensitive name", () => {
  assert.equal(findPersona(personas, "p-casual")?.name, "Casual");
  assert.equal(findPersona(personas, "work email")?.personaId, "p-work");
  assert.equal(findPersona(personas, "  WORK EMAIL ")?.personaId, "p-work");
});

test("findPersona accepts a unique name prefix but not an ambiguous one", () => {
  assert.equal(findPersona(personas, "work")?.personaId, "p-work");
  // "Casual" is an exact match, so it wins over the "Casual Slack" prefix.
  assert.equal(findPersona(personas, "casual")?.personaId, "p-casual");
  assert.equal(findPersona(personas, "cas"), undefined);
});

test("findPersona returns undefined for empty or unknown queries", () => {
  assert.equal(findPersona(personas, undefined), undefined);
  assert.equal(findPersona(personas, "   "), undefined);
  assert.equal(findPersona(personas, "nope"), undefined);
});

test("choosePersona uses the first candidate that still exists", () => {
  assert.equal(choosePersona(personas, [undefined, "deleted-id", "Casual Slack"])?.personaId, "p-casual-2");
  assert.equal(choosePersona(personas, ["Professional", "p-work"])?.personaId, "b-pro");
});

test("choosePersona falls back to the first user persona, then any persona", () => {
  assert.equal(choosePersona(personas, [])?.personaId, "p-work");
  assert.equal(choosePersona([personas[3]], ["missing"])?.personaId, "b-pro");
  assert.equal(choosePersona([], ["anything"]), undefined);
});

test("hasUsableSelection rejects empty and whitespace-only text", () => {
  assert.equal(hasUsableSelection(undefined), false);
  assert.equal(hasUsableSelection(""), false);
  assert.equal(hasUsableSelection(" \n\t"), false);
  assert.equal(hasUsableSelection(" hi "), true);
});
