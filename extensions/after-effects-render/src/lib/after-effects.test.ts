import assert from "node:assert/strict";
import { test } from "node:test";

import { aerenderCandidates, majorOf, toAfterEffects } from "./after-effects.ts";

test("aerender sits in the install folder on a Mac, in Support Files on Windows", () => {
  assert.deepEqual(
    aerenderCandidates({
      platform: "mac",
      path: "/Applications/Adobe After Effects 2027/Adobe After Effects 2027.app",
    }),
    [
      "/Applications/Adobe After Effects 2027/aerender",
      "/Applications/Adobe After Effects 2027/Support Files/aerender",
    ],
  );
  assert.equal(
    aerenderCandidates({ platform: "win", path: "C:/AE", exe: "C:/AE/Support Files/AfterFX.exe" })[0].replaceAll(
      "\\",
      "/",
    ),
    "C:/AE/Support Files/aerender.exe",
  );
});

test("major version from a version or a year", () => {
  assert.equal(majorOf("27.0.1"), 27);
  assert.equal(majorOf("2025"), 25);
  assert.equal(majorOf("2019"), null);
  assert.equal(majorOf(null), null);
});

test("installs without aerender are left out, the Beta goes first, then newest", () => {
  const apps = toAfterEffects(
    [
      {
        platform: "mac",
        name: "Adobe After Effects 2026",
        version: "26.2.0",
        path: "/Applications/Adobe After Effects 2026/Adobe After Effects 2026.app",
      },
      {
        platform: "mac",
        name: "Adobe After Effects 2027",
        version: "27.0.1",
        path: "/Applications/Adobe After Effects 2027/Adobe After Effects 2027.app",
      },
      {
        platform: "mac",
        name: "Adobe After Effects (Beta)",
        version: "27.1.0",
        path: "/Applications/Adobe After Effects (Beta)/Adobe After Effects (Beta).app",
      },
      {
        platform: "mac",
        name: "Adobe After Effects 2025",
        version: "25.0.0",
        path: "/Applications/Adobe After Effects 2025/Adobe After Effects 2025.app",
      },
    ],
    (path) => !path.includes("2025") && !path.includes("Support Files"),
  );
  assert.deepEqual(
    apps.map((a) => [a.name, a.major, a.beta]),
    [
      ["Adobe After Effects (Beta)", 27, true],
      ["Adobe After Effects 2027", 27, false],
      ["Adobe After Effects 2026", 26, false],
    ],
  );
});
