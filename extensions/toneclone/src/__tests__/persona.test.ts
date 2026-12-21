import test from "node:test";
import assert from "node:assert/strict";
import { getPersonaIcon } from "../utils/persona.ts";
import type { Persona } from "../types.ts";

function initialsOf(name: string): string {
  const icon = getPersonaIcon({ name } as Persona);
  const svg = Buffer.from(icon.source.replace("data:image/svg+xml;base64,", ""), "base64").toString();
  const match = svg.match(/font-family="system-ui">([^<]*)<\/text>/);
  assert.ok(match, "initials text not found in SVG");
  return match[1];
}

test("uses the first letters of the first two words", () => {
  assert.equal(initialsOf("Jane Doe"), "JD");
  assert.equal(initialsOf("work email"), "WE");
});

test("repeated, leading or trailing whitespace does not hide the second initial", () => {
  assert.equal(initialsOf("Jane  Doe"), "JD");
  assert.equal(initialsOf("  Jane Doe"), "JD");
  assert.equal(initialsOf("Jane\tDoe"), "JD");
});

test("falls back to P when no usable initials exist", () => {
  assert.equal(initialsOf("   "), "P");
  assert.equal(initialsOf("🙂"), "P");
});
