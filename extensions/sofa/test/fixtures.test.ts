/**
 * Runs the normalization over trimmed copies of the real feeds (test/fixtures, refreshed with
 * `npm run update-fixtures`). Only checks what holds for any snapshot, so a refresh does not break it.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildDataset, latestReleaseForModel } from "../src/sofa/normalize";
import { PLATFORM_IDS } from "../src/sofa/platforms";
import { RawFeeds } from "../src/sofa/types";

// Compiled to .test-build/test/, the fixtures stay in test/fixtures.
const FIXTURES = join(__dirname, "..", "..", "test", "fixtures");

const feeds: RawFeeds = {};
for (const platform of PLATFORM_IDS) {
  feeds[platform] = JSON.parse(readFileSync(join(FIXTURES, `${platform}.json`), "utf8"));
}
const dataset = buildDataset(feeds);

test("every platform has families with a latest release", () => {
  for (const platform of PLATFORM_IDS) {
    const families = dataset.families.filter((family) => family.platform === platform);
    assert.ok(families.length > 0, platform);
    for (const family of families) {
      assert.ok(family.major, `${family.label} has a major version`);
      assert.ok(family.releases.includes(family.latest), `${family.label} lists its latest release`);
      assert.equal(family.releases.filter((release) => release.isLatest).length, 1, family.label);
    }
  }
});

test("releases have unique keys, a name, a version and a valid date", () => {
  assert.equal(new Set(dataset.releases.map((release) => release.key)).size, dataset.releases.length);
  for (const release of dataset.releases) {
    assert.ok(release.name && release.version, release.key);
    assert.ok(release.releaseDate && !Number.isNaN(Date.parse(release.releaseDate)), `${release.key} date`);
  }
});

test("releases within a family are sorted newest first", () => {
  for (const family of dataset.families) {
    const dates = family.releases.map((release) => release.releaseDate ?? "");
    assert.deepEqual(dates, [...dates].sort().reverse(), family.label);
  }
});

test("every CVE of a release is in the index with that release as a fix", () => {
  const index = new Map(dataset.cves.map((cve) => [cve.id, cve]));
  for (const release of dataset.releases) {
    for (const ref of release.cves) {
      const cve = index.get(ref.id);
      assert.ok(cve?.fixedIn.includes(release), `${ref.id} in ${release.key}`);
      if (ref.exploited) assert.equal(cve?.exploited, true, ref.id);
    }
  }
});

test("Mac models resolve to board IDs, families and a build", () => {
  const macs = dataset.models.filter((model) => model.platform === "macos");
  assert.ok(macs.length > 50);
  assert.ok(macs.filter((model) => model.boardIds.length > 0).length > macs.length * 0.9);
  for (const model of macs) {
    for (const key of model.familyKeys) {
      const family = dataset.families.find((entry) => entry.key === key);
      assert.ok(family, key);
      const latest = latestReleaseForModel(model, family);
      assert.ok(latest.build, `${model.id} has a build for ${family.label}`);
      assert.ok(latest.release.allBuilds.includes(latest.build), `${model.id}: ${latest.build} belongs to the release`);
    }
  }
});

test("devices of the other platforms have names", () => {
  for (const platform of ["ios", "tvos", "watchos", "visionos"] as const) {
    const models = dataset.models.filter((model) => model.platform === platform);
    assert.ok(models.length > 0, platform);
    assert.ok(models.every((model) => model.name && model.id));
  }
});

test("macOS installers point to Apple's CDN", () => {
  assert.ok(dataset.installers.length > 0);
  for (const installer of dataset.installers) {
    assert.match(installer.url, /^https:\/\/[a-z.-]*apple\.com\//);
    assert.ok(installer.version);
  }
});

test("product keys belong to releases and builds of the feed", () => {
  assert.ok(dataset.productKeys.length > 0);
  const newest = dataset.families.find((family) => family.platform === "macos")?.latest;
  assert.ok(newest);
  const keys = dataset.productKeys.filter((key) => key.version === newest.version);
  assert.ok(keys.some((key) => key.kind === "minor" && key.variant === "patch"));
  for (const key of keys)
    assert.ok(newest.allBuilds.includes(key.build), `${key.key} names a build of ${newest.version}`);
});
