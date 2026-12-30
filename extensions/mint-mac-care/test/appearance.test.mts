// Which ink a command draws in (VM walk 9, 2026-12-22): Raycast 2.18.1 tells the first command opened after macOS
// switched the appearance from before the switch, so the plan page was black on a dark window.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { register } from "node:module";
import { test } from "node:test";
import type { Seen } from "../src/appearance.ts";
import type { Appearance } from "../src/mint-visuals.ts";

register("./raycast-api-hook.mjs", import.meta.url);
const { appearanceFrom } = await import("../src/appearance.ts");

/** Openings in order, each what Raycast and macOS say: what each is drawn in. */
function openings(says: Array<[Appearance, Appearance | undefined]>): Appearance[] {
  let last: Seen | undefined;
  return says.map(([raycast, system]) => {
    const { appearance, seen } = appearanceFrom(raycast, system, last);
    last = seen ?? last;
    return appearance;
  });
}

test("the first opening after macOS switched is drawn in what macOS shows, not in what Raycast still says", () => {
  // The walk's own order: light, then macOS dark with Raycast closed, "light" once more, then "dark".
  assert.deepEqual(
    openings([
      ["light", "light"],
      ["light", "dark"],
      ["dark", "dark"],
    ]),
    ["light", "dark", "dark"],
  );
  // Every evening and every morning of a Mac on Auto.
  const days = Array.from({ length: 5 }, () => [
    ["light", "dark"],
    ["dark", "dark"],
    ["dark", "light"],
    ["light", "light"],
  ]).flat() as Array<[Appearance, Appearance]>;
  assert.deepEqual(
    openings([["light", "light"], ...days]).slice(1),
    days.map(([, system]) => system),
  );
});

test("one opening a day still follows macOS", () => {
  assert.deepEqual(
    openings([
      ["light", "light"],
      ["light", "dark"],
      ["dark", "light"],
      ["light", "dark"],
    ])[1],
    "dark",
  );
});

test("a theme Raycast keeps for itself is followed, whatever macOS shows", () => {
  // Never agreed: Raycast's from the first opening.
  assert.deepEqual(
    openings([
      ["dark", "light"],
      ["dark", "light"],
      ["dark", "dark"],
      ["dark", "light"],
      ["dark", "light"],
    ]),
    ["dark", "dark", "dark", "dark", "dark"],
  );
  // Agreed at first: one opening is taken for a switch, and never again.
  assert.deepEqual(
    openings([
      ["dark", "dark"],
      ["dark", "light"],
      ["dark", "light"],
      ["dark", "dark"],
      ["dark", "light"],
    ]).slice(2),
    ["dark", "dark", "dark"],
  );
});

test("following macOS again is noticed once the two switch together", () => {
  assert.deepEqual(
    openings([
      ["dark", "light"],
      ["dark", "light"],
      ["light", "light"],
      ["light", "dark"],
    ]),
    ["dark", "dark", "light", "dark"],
  );
});

test("when macOS does not answer, Raycast's word stands and nothing is noted", () => {
  assert.deepEqual(appearanceFrom("light", undefined, { raycast: "light", system: "light" }), { appearance: "light" });
});

test("every picture asks appearance.ts, none reads Raycast's word alone", () => {
  for (const file of readdirSync(new URL("../src", import.meta.url))) {
    if (file === "appearance.ts" || !/\.tsx?$/.test(file)) continue;
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /environment\.appearance/, file);
  }
});
