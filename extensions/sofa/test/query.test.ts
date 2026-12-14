import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDataset } from "../src/sofa/normalize";
import {
  cveDetails,
  findCves,
  findModels,
  findReleases,
  latestReleases,
  macInstallers,
  parseCveId,
  parsePlatform,
  parseVersion,
  releaseDetails,
  versionStatus,
} from "../src/sofa/query";
import { RawFeeds, RawRelease } from "../src/sofa/types";

const NOW = new Date("2026-12-14T12:00:00Z");

function release(version: string, build: string, date: string, extra: RawRelease = {}): RawRelease {
  return {
    ProductVersion: version,
    Build: build,
    UpdateName: `macOS ${version}`,
    ReleaseDate: `${date}T00:00:00Z`,
    SecurityInfo: `https://support.apple.com/${version}`,
    ...extra,
  };
}

const golden = [
  release("27.2.1", "26B131", "2026-11-09", {
    UpdateName: "macOS Golden Gate 27.2.1",
    CVEs: { "CVE-2026-500": { ActivelyExploited: true, InKEV: true }, "CVE-2026-400": {} },
    ActivelyExploitedCVEs: ["CVE-2026-500"],
    UpdateSummary: { Priority: "high", Summary: "Fixes 1 exploited vulnerability" },
    Builds: [{ Build: "26B131", SupportedDevices: ["J413AP"] }],
  }),
  release("27.2", "26B123", "2026-10-26", { CVEs: { "CVE-2026-400": {}, "CVE-2026-300": {} } }),
  release("27.1", "26B100", "2026-10-01", { CVEs: { "CVE-2026-200": {} }, DeviceScope: "device-specific" }),
  release("27.0", "26A100", "2026-09-14", { CVEs: { "CVE-2026-100": {} } }),
];
const tahoe = [release("26.7.3", "25G342", "2026-11-09", { CVEs: { "CVE-2026-400": {} } })];

const FEEDS: RawFeeds = {
  macos: {
    OSVersions: [
      { OSVersion: "Golden Gate 27", Latest: golden[0], SecurityReleases: golden },
      { OSVersion: "Tahoe 26", Latest: tahoe[0], SecurityReleases: tahoe },
    ],
    Models: {
      "Mac14,2": { MarketingName: "MacBook Air (M2, 2022)", SupportedOS: ["Golden Gate 27", "Tahoe 26"] },
      "MacBookPro16,1": { MarketingName: "MacBook Pro (16-inch, 2019)", SupportedOS: ["Tahoe 26"] },
    },
    Devices: { J413AP: { DeviceID: "Mac14,2" }, J152FAP: { DeviceID: "MacBookPro16,1" } },
    CVEDetails: {
      "CVE-2026-500": {
        Exploited: true,
        Apple: { Component: "WebKit", Impact: "Processing web content may lead to code execution" },
        KEV: { DateAdded: "2026-11-10", DueDate: "2026-12-01" },
      },
      "CVE-2026-400": { Apple: { Component: "Kernel", Impact: "An app may gain root privileges" } },
    },
    InstallationApps: {
      LatestUMA: { Version: "27.2.1", Build: "26B131", URL: "https://swcdn.apple.com/a.pkg", Size: 17820346196 },
      AllPreviousUMA: [{ Version: "26.7.3", Build: "25G342", URL: "https://swcdn.apple.com/c.pkg" }],
      LatestMacIPSW: {
        MacOSIPSWURL: "https://updates.cdn-apple.com/d.ipsw",
        MacOSIPSWBuild: "26B131",
        MacOSIPSWVersion: "27.2.1",
      },
    },
  },
  ios: {
    OSVersions: [
      {
        OSVersion: "27",
        Latest: {
          ProductVersion: "27.2.1",
          Build: "24B92034",
          UpdateName: "iOS 27.2.1 and iPadOS 27.2.1",
          ReleaseDate: "2026-11-10T00:00:00Z",
          SupportedDevices: ["iPhone17,1"],
          CVEs: { "CVE-2026-500": { ActivelyExploited: true } },
        },
        SecurityReleases: [],
      },
    ],
    Devices: { "iPhone17,1": { MarketingName: "iPhone 16 Pro" } },
  },
};
const dataset = buildDataset(FEEDS);

test("parsePlatform understands the names people use", () => {
  assert.equal(parsePlatform("macOS"), "macos");
  assert.equal(parsePlatform("Mac OS"), "macos");
  assert.equal(parsePlatform("iPadOS"), "ios");
  assert.equal(parsePlatform("Apple Watch"), "watchos");
  assert.equal(parsePlatform(""), undefined);
  assert.equal(parsePlatform(undefined), undefined);
  assert.equal(parsePlatform("all"), undefined);
  assert.throws(() => parsePlatform("Windows"), /Unknown platform/);
});

test("parseVersion and parseCveId clean up input", () => {
  assert.equal(parseVersion("macOS 26.7.3"), "26.7.3");
  assert.equal(parseVersion("v27"), "27");
  assert.equal(parseVersion("latest"), "");
  assert.equal(parseCveId("cve-2026-500"), "CVE-2026-500");
  assert.equal(parseCveId("2026-111497"), "CVE-2026-111497");
});

test("latestReleases returns one entry per major version", () => {
  const all = latestReleases(dataset, undefined, NOW);
  assert.deepEqual(
    all.map((entry) => `${entry.platform} ${entry.version}`),
    ["macos 27.2.1", "macos 26.7.3", "ios 27.2.1"],
  );
  assert.equal(all[0].daysSinceRelease, 35);
  assert.equal(all[0].releaseDate, "2026-11-09");
  assert.deepEqual(all[0].activelyExploitedCves, ["CVE-2026-500"]);
  assert.equal(latestReleases(dataset, "ios", NOW).length, 1);
});

test("findReleases filters by platform, major version, date and exploitation", () => {
  assert.equal(findReleases(dataset, {}, NOW).total, 6);
  assert.deepEqual(
    findReleases(dataset, { platform: "macos", majorVersion: "macOS 27" }, NOW).releases.map((entry) => entry.version),
    ["27.2.1", "27.2", "27.1", "27.0"],
  );
  assert.deepEqual(
    findReleases(dataset, { since: "2026-11-01" }, NOW).releases.map((entry) => `${entry.platform} ${entry.version}`),
    ["ios 27.2.1", "macos 27.2.1", "macos 26.7.3"],
  );
  assert.equal(findReleases(dataset, { onlyWithExploitedCves: true }, NOW).total, 2);
  const limited = findReleases(dataset, { limit: 2 }, NOW);
  assert.equal(limited.returned, 2);
  assert.equal(limited.total, 6);
  assert.throws(() => findReleases(dataset, { since: "last week" }, NOW), /not a date/);
});

test("releaseDetails lists CVE IDs and installers, and explains a miss", () => {
  const details = releaseDetails(dataset, "macos", "macOS 27.2.1", NOW);
  assert.equal(details.found, true);
  if (details.found) {
    assert.deepEqual(details.cveIds, ["CVE-2026-500", "CVE-2026-400"]);
    assert.equal(details.priority, "high");
    assert.deepEqual(
      details.installers?.map((installer) => installer.url),
      ["https://swcdn.apple.com/a.pkg", "https://updates.cdn-apple.com/d.ipsw"],
    );
  }
  const missing = releaseDetails(dataset, "macos", "27.9", NOW);
  assert.equal(missing.found, false);
  if (!missing.found) assert.deepEqual(missing.releasesOfMajorVersion, ["27.2.1", "27.2", "27.1", "27.0"]);
  assert.equal(releaseDetails(dataset, "ios", "27.2.1", NOW).found && true, true);
});

test("versionStatus sums up what an old version is missing", () => {
  const status = versionStatus(dataset, "macos", "27.0", NOW);
  assert.equal(status.known, true);
  if (!status.known) return;
  assert.equal(status.isLatestOfMajorVersion, false);
  assert.equal(status.isNewestMajorVersion, true);
  assert.equal(status.newerReleasesCount, 3);
  // CVE-2026-400 is fixed in two of the newer releases but counts once.
  assert.equal(status.missingCveCount, 4);
  assert.deepEqual(status.missingActivelyExploitedCves, ["CVE-2026-500"]);
  assert.deepEqual(
    status.newerReleases.map((entry) => entry.version),
    ["27.1", "27.2", "27.2.1"],
  );
  assert.equal(status.newerReleases[0].onlyForSomeDevices, true);
  assert.equal(status.latestOfMajorVersion.version, "27.2.1");
  assert.equal(status.newestMajorVersion, undefined);
});

test("versionStatus for a current, an in-between and an unknown version", () => {
  const current = versionStatus(dataset, "macos", "26.7.3", NOW);
  assert.equal(current.known && current.isLatestOfMajorVersion, true);
  assert.equal(current.known && current.isNewestMajorVersion, false);
  assert.equal(current.known && current.newestMajorVersion?.version, "27.2.1");
  assert.equal(current.known && current.missingCveCount, 0);

  // 27.1.5 was never released; it is still compared by number.
  const between = versionStatus(dataset, "macos", "27.1.5", NOW);
  assert.equal(between.known && between.inFeed, false);
  assert.equal(between.known && between.newerReleasesCount, 2);

  const old = versionStatus(dataset, "macos", "11.7", NOW);
  assert.equal(old.known, false);
  if (!old.known) {
    assert.deepEqual(old.majorVersionsInFeed, ["macOS Golden Gate 27", "macOS Tahoe 26"]);
    assert.equal(old.newestRelease?.version, "27.2.1");
  }
});

test("findCves searches text and filters by platform and status", () => {
  assert.deepEqual(
    findCves(dataset, { text: "webkit" }).cves.map((cve) => cve.id),
    ["CVE-2026-500"],
  );
  assert.deepEqual(
    findCves(dataset, { platform: "ios" }).cves.map((cve) => cve.id),
    ["CVE-2026-500"],
  );
  assert.deepEqual(
    findCves(dataset, { onlyActivelyExploited: true }).cves.map((cve) => cve.id),
    ["CVE-2026-500"],
  );
  const kernel = findCves(dataset, { text: "kernel" }).cves[0];
  assert.deepEqual(kernel.fixedIn, ["macOS Golden Gate 27.2.1", "macOS Tahoe 26.7.3", "macOS Golden Gate 27.2"]);
  assert.equal(findCves(dataset, { limit: 1 }).returned, 1);
  assert.equal(findCves(dataset, {}).total, 5);
});

test("cveDetails lists every fix across platforms", () => {
  const details = cveDetails(dataset, "cve-2026-500");
  assert.equal(details.found, true);
  if (details.found) {
    assert.equal(details.activelyExploited, true);
    assert.equal(details.cisaKev?.dueDate, "2026-12-01");
    assert.deepEqual(
      details.fixedIn.map((fix) => `${fix.platform} ${fix.release} ${fix.releaseDate}`),
      ["ios iOS 27.2.1 2026-11-10", "macos macOS Golden Gate 27.2.1 2026-11-09"],
    );
  }
  const missing = cveDetails(dataset, "CVE-1999-0001");
  assert.equal(missing.found, false);
  assert.equal(missing.nvd, "https://nvd.nist.gov/vuln/detail/CVE-1999-0001");
});

test("findModels matches names without their punctuation, identifiers and board IDs", () => {
  const air = findModels(dataset, "macbook air m2 2022").models;
  assert.equal(air.length, 1);
  assert.equal(air[0].identifier, "Mac14,2");
  assert.deepEqual(air[0].newestSupported, { release: "macOS Golden Gate 27.2.1", build: "26B131" });
  assert.deepEqual(air[0].notSupported, []);
  assert.equal(air[0].appleSilicon, true);
  assert.equal(air[0].installersForNewest?.length, 2);

  const intel = findModels(dataset, "MacBookPro16,1").models[0];
  assert.deepEqual(intel.notSupported, ["macOS Golden Gate 27"]);
  assert.equal(intel.newestSupported?.release, "macOS Tahoe 26.7.3");
  assert.equal(intel.appleSilicon, false);
  assert.deepEqual(
    intel.installersForNewest?.map((installer) => installer.kind),
    ["InstallAssistant.pkg"],
  );

  assert.equal(findModels(dataset, "j413ap").models[0].identifier, "Mac14,2");
  assert.equal(findModels(dataset, "iphone 16").models[0].newestSupported?.release, "iOS 27.2.1");
  assert.equal(findModels(dataset, "macbook", "ios").total, 0);
  assert.equal(findModels(dataset, "macbook").total, 2);
  assert.throws(() => findModels(dataset, "  "), /model name or identifier/);
});

test("macInstallers returns the newest, a version or a whole major version", () => {
  assert.deepEqual(
    macInstallers(dataset).installers.map((installer) => installer.version),
    ["27.2.1", "27.2.1"],
  );
  assert.deepEqual(
    macInstallers(dataset, "26").installers.map((installer) => installer.url),
    ["https://swcdn.apple.com/c.pkg"],
  );
  const none = macInstallers(dataset, "15.0");
  assert.equal(none.returned, 0);
  assert.deepEqual(none.versionsWithInstallers, ["27.2.1", "26.7.3"]);
});
