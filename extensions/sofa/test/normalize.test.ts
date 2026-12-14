import assert from "node:assert/strict";
import { test } from "node:test";
import { compareVersions, daysSince, formatBytes, formatDate, relativeDays } from "../src/sofa/format";
import {
  buildDataset,
  compareCveIds,
  familyLabel,
  installersFor,
  isAppleSilicon,
  latestReleaseForModel,
  majorOf,
  searchCves,
  shortName,
} from "../src/sofa/normalize";
import { RawFeeds } from "../src/sofa/types";

/** A small made-up feed set that has every special case the real feeds have. */
const FEEDS: RawFeeds = {
  macos: {
    LastCheck: "2026-12-14T01:00:39Z",
    OSVersions: [
      {
        OSVersion: "Tahoe 26",
        Latest: {
          ProductVersion: "26.7.3",
          Build: "25G342",
          UpdateName: "macOS Tahoe 26.7.3",
          ReleaseDate: "2026-11-09T00:00:00Z",
        },
        SecurityReleases: [
          {
            ProductVersion: "26.7.3",
            Build: "25G342",
            UpdateName: "macOS Tahoe 26.7.3",
            ReleaseDate: "2026-11-09T00:00:00Z",
            CVEs: { "CVE-2026-0001": {} },
            Builds: [{ Build: "25G342", SupportedDevices: ["J413AP", "J152FAP"] }],
          },
        ],
      },
      {
        OSVersion: "Golden Gate 27",
        Latest: {
          ProductVersion: "27.2.1",
          Build: "26B8132",
          UpdateName: "macOS Golden Gate 27.2.1",
          ReleaseDate: "2026-11-09T00:00:00Z",
          SecurityInfo: "https://support.apple.com/en-us/149718",
          SecurityInfoContext: "Context only in Latest",
          UpdateSummary: {
            Priority: "high",
            Summary: "Fixes 1 exploited vulnerability",
            Recommendation: "Update soon",
          },
          CVEs: {
            "CVE-2026-0001": {},
            "CVE-2026-111497": { ActivelyExploited: true, InKEV: true },
            "CVE-2025-9": null,
          },
          ActivelyExploitedCVEs: ["CVE-2026-111497"],
        },
        SecurityReleases: [
          {
            ProductVersion: "27.2.1",
            Build: "26B8132",
            UpdateName: "macOS Golden Gate 27.2.1",
            ReleaseDate: "2026-11-09T00:00:00Z",
            CVEs: {
              "CVE-2026-0001": {},
              "CVE-2026-111497": { ActivelyExploited: true, InKEV: true },
              "CVE-2025-9": null,
            },
            ActivelyExploitedCVEs: ["CVE-2026-111497"],
            Builds: [
              { Build: "26B131", SupportedDevices: ["J413AP"] },
              { Build: "26B8132", SupportedDevices: ["K114cAP"] },
            ],
          },
          {
            ProductVersion: "27.2",
            Build: "26B123",
            UpdateName: "macOS Golden Gate 27.2",
            ReleaseDate: "2026-10-26T00:00:00Z",
            CVEs: { "CVE-2026-0002": {} },
            ActivelyExploitedCVEs: ["CVE-2026-0003"],
          },
        ],
      },
    ],
    Models: {
      "Mac14,2": { MarketingName: "MacBook Air (M2, 2022)", SupportedOS: ["Golden Gate 27", "Tahoe 26", "Sequoia 15"] },
      "MacBookPro16,1": { MarketingName: "MacBook Pro (16-inch, 2019)", SupportedOS: ["Tahoe 26"] },
      "Mac17,1": { MarketingName: "MacBook Pro (14-inch, M5)", SupportedOS: ["Golden Gate 27"] },
    },
    Devices: {
      J413AP: { DeviceID: "Mac14,2", MarketingName: "MacBook Air (M2, 2022)" },
      J152FAP: { DeviceID: "MacBookPro16,1", MarketingName: "MacBook Pro (16-inch, 2019)" },
      K114cAP: { DeviceID: "Mac17,1", MarketingName: "MacBook Pro (14-inch, M5)" },
    },
    CVEDetails: {
      "CVE-2026-0001": { Exploited: false, Apple: { Component: "Kernel", Impact: "An app may gain root privileges" } },
      "CVE-2026-111497": {
        Exploited: true,
        KEV: { DateAdded: "2026-11-01", DueDate: "2026-11-22", VendorProject: "Google", Product: "Brotli" },
      },
    },
    XProtectPlistConfigData: { ReleaseDate: "2026-11-20T18:01:49Z", "com.apple.XProtect": "5377" },
    XProtectPayloads: {
      "com.apple.XProtectFramework.XProtect": "171",
      "com.apple.XprotectFramework.PluginService": "74",
    },
    InstallationApps: {
      LatestUMA: {
        Title: "macOS 27 Golden Gate",
        Version: "27.2.1",
        Build: "26B131",
        URL: "https://example.com/a.pkg",
        Size: 17820346196,
      },
      AllPreviousUMA: [
        { Title: "macOS 27 Golden Gate", Version: "27.2.1", Build: "26B8132", URL: "https://example.com/b.pkg" },
        { Title: "macOS 27 Golden Gate", Version: "27.2.1", Build: "26B131", URL: "https://example.com/a.pkg" },
        { Title: "macOS 26 Tahoe", Version: "26.7.3", Build: "25G342", URL: "https://example.com/c.pkg" },
      ],
      LatestMacIPSW: {
        MacOSIPSWURL: "https://example.com/d.ipsw",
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
          ReleaseDate: "2026-11-09T00:00:00Z",
        },
        SecurityReleases: [
          {
            ProductVersion: "27.2.1",
            Build: "24B92034",
            UpdateName: "iOS 27.2.1 and iPadOS 27.2.1",
            ReleaseDate: "2026-11-09T00:00:00Z",
            SupportedDevices: ["iPhone17,1"],
            DeviceScope: "device-specific",
            CVEs: { "CVE-2026-0001": {} },
          },
          {
            ProductVersion: "27.2",
            Build: "24B80",
            UpdateName: "iOS 27.2 and iPadOS 27.2",
            ReleaseDate: "2026-10-26T00:00:00Z",
            SupportedDevices: ["iPhone17,1", "iPad12,1"],
          },
        ],
      },
    ],
    Devices: {
      "iPhone17,1": { MarketingName: "iPhone 16 Pro" },
      "iPad12,1": { MarketingName: "iPad (9th generation)" },
      "iPhone10,1": { MarketingName: "iPhone 8" },
    },
    CVEDetails: {
      "CVE-2026-0001": {
        Apple: { Component: "Should not replace Kernel", Description: "A logic issue was addressed." },
      },
    },
  },
  safari: {
    AppVersions: [
      {
        AppVersion: "Safari 27",
        Latest: { ProductVersion: "27.2", UpdateName: "Safari 27.2", ReleaseDate: "2026-10-26T00:00:00Z" },
        SecurityReleases: [],
      },
    ],
  },
};

const dataset = buildDataset(FEEDS);
const family = (label: string) => {
  const found = dataset.families.find((entry) => entry.label === label);
  assert.ok(found, `family ${label}`);
  return found;
};
const model = (id: string) => {
  const found = dataset.models.find((entry) => entry.id === id);
  assert.ok(found, `model ${id}`);
  return found;
};
const cve = (id: string) => {
  const found = dataset.cves.find((entry) => entry.id === id);
  assert.ok(found, `cve ${id}`);
  return found;
};

test("family labels and major versions", () => {
  assert.equal(familyLabel("macos", "Golden Gate 27"), "macOS Golden Gate 27");
  assert.equal(familyLabel("ios", "27"), "iOS 27");
  assert.equal(familyLabel("tvos", "tvOS 27"), "tvOS 27");
  assert.equal(familyLabel("safari", "Safari 27"), "Safari 27");
  assert.equal(majorOf("macOS Golden Gate 27"), "27");
  assert.equal(majorOf("visionOS 2"), "2");
  assert.equal(shortName({ family: "iOS 27", version: "27.2.1" }), "iOS 27.2.1");
  assert.equal(shortName({ family: "macOS Golden Gate 27", version: "27.2.1" }), "macOS Golden Gate 27.2.1");
});

test("families are in platform order, newest major version first", () => {
  assert.deepEqual(
    dataset.families.map((entry) => entry.label),
    ["macOS Golden Gate 27", "macOS Tahoe 26", "iOS 27", "Safari 27"],
  );
});

test("Latest is merged into its security release instead of being listed twice", () => {
  const golden = family("macOS Golden Gate 27");
  assert.deepEqual(
    golden.releases.map((release) => release.version),
    ["27.2.1", "27.2"],
  );
  assert.equal(golden.latest.context, "Context only in Latest");
  assert.equal(golden.latest.priority, "high");
  assert.equal(golden.latest.isLatest, true);
  assert.equal(golden.releases[1].isLatest, false);
  // The device list comes from the builds of the security release.
  assert.deepEqual(golden.latest.supportedDevices.sort(), ["J413AP", "K114cAP"]);
});

test("a Latest without a security release still becomes a release", () => {
  const safari = family("Safari 27");
  assert.equal(safari.releases.length, 1);
  assert.equal(safari.latest.name, "Safari 27.2");
  assert.equal(safari.latest.build, undefined);
});

test("exploited CVEs come first and include those only named in the exploited list", () => {
  const golden = family("macOS Golden Gate 27");
  assert.deepEqual(golden.latest.cves[0], { id: "CVE-2026-111497", exploited: true, inKev: true });
  assert.equal(golden.latest.exploitedCount, 1);
  assert.deepEqual(
    golden.latest.cves.map((ref) => ref.id),
    ["CVE-2026-111497", "CVE-2026-0001", "CVE-2025-9"],
  );
  assert.deepEqual(golden.releases[1].cves, [
    { id: "CVE-2026-0003", exploited: true, inKev: false },
    { id: "CVE-2026-0002", exploited: false, inKev: false },
  ]);
});

test("release keys are unique", () => {
  assert.equal(new Set(dataset.releases.map((release) => release.key)).size, dataset.releases.length);
});

test("CVE index merges details of all feeds and lists every fixing release", () => {
  const shared = cve("CVE-2026-0001");
  assert.equal(shared.component, "Kernel");
  assert.equal(shared.description, "A logic issue was addressed.");
  assert.deepEqual(shared.fixedIn.map((release) => release.name).sort(), [
    "iOS 27.2.1 and iPadOS 27.2.1",
    "macOS Golden Gate 27.2.1",
    "macOS Tahoe 26.7.3",
  ]);
  const exploited = cve("CVE-2026-111497");
  assert.equal(exploited.exploited, true);
  assert.equal(exploited.inKev, true);
  assert.equal(exploited.kev?.product, "Brotli");
  assert.equal(exploited.lastFixDate, "2026-11-09T00:00:00Z");
});

test("searchCves filters by words and status and reports the total", () => {
  assert.deepEqual(
    searchCves(dataset.cves, "", "exploited").matches.map((entry) => entry.id),
    ["CVE-2026-111497", "CVE-2026-0003"],
  );
  assert.deepEqual(
    searchCves(dataset.cves, "", "kev").matches.map((entry) => entry.id),
    ["CVE-2026-111497"],
  );
  assert.deepEqual(
    searchCves(dataset.cves, "kernel tahoe").matches.map((entry) => entry.id),
    ["CVE-2026-0001"],
  );
  assert.deepEqual(
    searchCves(dataset.cves, "cve-2026-0002").matches.map((entry) => entry.id),
    ["CVE-2026-0002"],
  );
  const limited = searchCves(dataset.cves, "", "all", 2);
  assert.equal(limited.matches.length, 2);
  assert.equal(limited.total, dataset.cves.length);
});

test("CVE IDs sort newest first, by number and not as text", () => {
  assert.deepEqual(["CVE-2025-9", "CVE-2026-20", "CVE-2026-111497"].sort(compareCveIds), [
    "CVE-2026-111497",
    "CVE-2026-20",
    "CVE-2025-9",
  ]);
});

test("Mac models get board IDs and only the families that are in the feed", () => {
  const air = model("Mac14,2");
  assert.deepEqual(air.boardIds, ["J413AP"]);
  assert.deepEqual(air.familyKeys, ["macos/macOS Golden Gate 27", "macos/macOS Tahoe 26"]);
  assert.deepEqual(model("MacBookPro16,1").familyKeys, ["macos/macOS Tahoe 26"]);
});

test("a Mac gets the build that is meant for its board", () => {
  const golden = family("macOS Golden Gate 27");
  assert.equal(latestReleaseForModel(model("Mac14,2"), golden).build, "26B131");
  assert.equal(latestReleaseForModel(model("Mac17,1"), golden).build, "26B8132");
});

test("devices of other platforms skip releases that are not for them", () => {
  const ios = family("iOS 27");
  assert.deepEqual(model("iPhone17,1").familyKeys, ["ios/iOS 27"]);
  assert.equal(latestReleaseForModel(model("iPhone17,1"), ios).release.version, "27.2.1");
  assert.equal(latestReleaseForModel(model("iPad12,1"), ios).release.version, "27.2");
  assert.deepEqual(model("iPhone10,1").familyKeys, []);
});

test("installers are deduplicated and sorted, the build of the model first", () => {
  assert.equal(dataset.installers.length, 4);
  assert.deepEqual(
    installersFor(dataset.installers, "27.2.1", "26B8132").map((installer) => `${installer.kind} ${installer.build}`),
    ["InstallAssistant 26B8132", "InstallAssistant 26B131", "IPSW 26B131"],
  );
  assert.deepEqual(installersFor(dataset.installers, "15.0"), []);
});

test("Apple silicon detection", () => {
  for (const id of ["Mac14,2", "Macmini9,1", "MacBookPro18,3", "iMac21,1", "VirtualMac2,1"]) {
    assert.equal(isAppleSilicon(id), true, id);
  }
  for (const id of ["MacBookPro16,1", "iMac20,1", "MacPro7,1", "Macmini8,1"]) {
    assert.equal(isAppleSilicon(id), false, id);
  }
});

test("XProtect versions and last check", () => {
  assert.deepEqual(dataset.xprotect, {
    config: "5377",
    framework: "171",
    pluginService: "74",
    releaseDate: "2026-11-20T18:01:49Z",
  });
  assert.equal(dataset.lastCheck.macos, "2026-12-14T01:00:39Z");
});

test("missing or empty feeds do not break the dataset", () => {
  assert.deepEqual(buildDataset({}).families, []);
  const partial = buildDataset({ tvos: { OSVersions: [{ OSVersion: "tvOS 27", SecurityReleases: [] }] } });
  assert.deepEqual(partial.families, []);
  assert.deepEqual(partial.models, []);
});

test("format helpers", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  assert.equal(daysSince("2026-11-09T00:00:00Z", now), 35);
  assert.equal(daysSince("2026-12-14T00:00:00Z", now), 0);
  assert.equal(daysSince(undefined, now), undefined);
  assert.equal(daysSince("nonsense", now), undefined);
  assert.equal(relativeDays(0), "today");
  assert.equal(relativeDays(1), "yesterday");
  assert.equal(relativeDays(35), "35 days ago");
  assert.equal(formatDate("2026-11-09T00:00:00Z"), "9 Nov 2026");
  assert.equal(formatDate("2027-03-14"), "14 Mar 2027");
  assert.equal(formatBytes(17820346196), "17.8 GB");
  assert.equal(formatBytes(undefined), "");
  assert.ok(compareVersions("26.10", "26.9") > 0);
  assert.equal(compareVersions("27.0", "27"), 0);
});
