import assert from "node:assert/strict";
import { test } from "node:test";
import type { AepComp } from "aep-facts";

import { formatSeconds, groupComps, isNameUnique, queueLines, versionProblem } from "./aep.ts";

const comp = (id: number, name: string, folder: string, usedIn: number, duration: number): AepComp => ({
  id,
  name,
  folder,
  usedIn,
  duration,
  width: 1920,
  height: 1080,
  frameRate: 30,
  layers: 1,
});

test("top-level comps come first, longest first, then precomps by bin", () => {
  const groups = groupComps([
    comp(1, "Shot 01", "Precomps", 1, 5),
    comp(2, "Short Cut", "", 0, 15),
    comp(3, "Main", "01 Comps", 0, 60),
    comp(4, "Logo", "", 2, 3),
  ]);
  assert.deepEqual(
    groups.map((g) => [g.title, g.comps.map((c) => c.name)]),
    [
      ["Top-Level Comps", ["Main", "Short Cut"]],
      ["Precomps · Precomps", ["Shot 01"]],
      ["Precomps", ["Logo"]],
    ],
  );
});

test("a comp name used twice can't be picked by name", () => {
  const comps = [comp(1, "Main", "", 0, 1), comp(2, "Main", "Old", 0, 1), comp(3, "End", "", 0, 1)];
  assert.equal(isNameUnique(comps, "Main"), false);
  assert.equal(isNameUnique(comps, "End"), true);
});

test("a project saved by a newer After Effects is refused", () => {
  assert.match(versionProblem({ major: 27, savedWith: "27.1" }, 26, "Adobe After Effects 2026") ?? "", /newer/);
  assert.equal(versionProblem({ major: 25, savedWith: "25.0" }, 26, "AE"), null);
  assert.equal(versionProblem({ major: null, savedWith: null }, 26, "AE"), null);
  assert.equal(versionProblem({ major: 27, savedWith: "27.1" }, null, "AE"), null);
});

test("render queue lines and durations", () => {
  assert.deepEqual(
    queueLines([
      { compId: 1, compName: "Main", outputTemplate: null, outputFile: "Main.mp4", outputFolder: null },
      { compId: 2, compName: null, outputTemplate: null, outputFile: null, outputFolder: null },
    ]),
    ["Main → Main.mp4", "Comp 2"],
  );
  assert.equal(formatSeconds(9.6), "10s");
  assert.equal(formatSeconds(125), "2:05");
});
