import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDataset, parseProductKey, productKeysFor, universalBuild } from "../src/sofa/normalize";
import {
  buildPlan,
  daysUntil,
  deferralTimeline,
  deferredUntil,
  enforcementDeclaration,
  installTonightCommand,
  localDateTime,
  parseDeadline,
  parseDeferral,
  planMarkdown,
  plannableReleases,
  settingsDeclaration,
} from "../src/sofa/planner";
import { betaList, updatePlan } from "../src/sofa/query";
import { RawFeeds, RawRelease } from "../src/sofa/types";

const NOW = new Date("2026-12-16T09:00:00Z");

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
  release("27.3", "26C62", "2026-12-14", {
    ExpirationDate: "2027-03-16",
    Builds: [{ Build: "26C62", SupportedDevices: ["A", "B", "C"] }],
  }),
  // The feed names the hardware-specific build as the release's build.
  release("27.2.1", "26B8132", "2026-11-09", {
    ExpirationDate: "2027-03-16",
    AllBuilds: ["26B8132", "26B131"],
    Builds: [
      { Build: "26B131", SupportedDevices: ["A", "B"] },
      { Build: "26B8132", SupportedDevices: ["C"] },
    ],
  }),
];
const sequoia = [release("15.8.4", "24H326", "2026-12-14", { ExpirationDate: "2027-03-16" })];

const FEEDS: RawFeeds = {
  macos: {
    OSVersions: [
      { OSVersion: "Golden Gate 27", Latest: golden[0], SecurityReleases: golden },
      { OSVersion: "Sequoia 15", Latest: sequoia[0], SecurityReleases: sequoia },
    ],
    ProductKeys: {
      "27": {
        Update: [
          "MSU_UPDATE_26C62_patch_27.3_minor",
          "MSU_UPDATE_26C62_full_27.3_minor",
          "MSU_UPDATE_26B131_patch_27.2.1_minor",
          "MSU_UPDATE_26B131_full_27.2.1_minor",
          "MSU_UPDATE_26B8132_patch_27.2.1_minor",
          "MSU_UPDATE_26B8132_full_27.2.1_minor",
          "something else",
        ],
      },
      "26": {
        Update: ["MSU_UPDATE_25G429_patch_26.7.4_minor"],
        Upgrade: ["MSU_UPDATE_26C62_full_27.3_major", "MSU_UPDATE_26C62_patch_27.3_major"],
        BackgroundSecurityImprovement: ["MSU_UPDATE_25D771400a_patch_26.3.2_rsr"],
      },
    },
  },
};
const SUMMARY = {
  Betas: {
    iOS: { Version: "27.4 beta", Build: "24D5036h", Released: "2026-12-15" },
    macOS: { Version: "27.4 beta", Build: "26D5036g", Released: "2026-12-15" },
    tvOS: null,
    watchOS: { Build: "no version" },
  },
};
const dataset = buildDataset(FEEDS, SUMMARY);

test("product keys are parsed with the major version they start from", () => {
  assert.deepEqual(parseProductKey("MSU_UPDATE_26C62_patch_27.3_minor", "27"), {
    key: "MSU_UPDATE_26C62_patch_27.3_minor",
    build: "26C62",
    variant: "patch",
    version: "27.3",
    kind: "minor",
    fromMajor: "27",
  });
  assert.equal(parseProductKey("MSU_UPDATE_25D771400a_full_26.3.2_rsr", "26")?.kind, "rsr");
  assert.equal(parseProductKey("garbage", "27"), undefined);
  assert.equal(dataset.productKeys.length, 10);
  // Updates before upgrades and patch before full, whatever the feed order.
  assert.deepEqual(
    productKeysFor(dataset.productKeys, "27.3").map((key) => `${key.variant}/${key.kind}/${key.fromMajor}`),
    ["patch/minor/27", "full/minor/27", "patch/major/26", "full/major/26"],
  );
  assert.equal(productKeysFor(dataset.productKeys, "27.2.1", "26B8132").length, 2);
  assert.deepEqual(productKeysFor(dataset.productKeys, "15.8.4"), []);
});

test("the universal build is the one for the most Macs", () => {
  const releases = plannableReleases(dataset);
  assert.deepEqual(
    releases.map((entry) => entry.version),
    ["27.3", "27.2.1", "15.8.4"],
  );
  assert.equal(universalBuild(releases[1]), "26B131");
  assert.equal(universalBuild(releases[2]), "24H326");
});

test("betas come from the summary, in platform order", () => {
  assert.deepEqual(
    dataset.betas.map((beta) => `${beta.platform}|${beta.name}|${beta.build}`),
    ["macos|macOS 27.4 beta|26D5036g", "ios|iOS & iPadOS 27.4 beta|24D5036h"],
  );
  assert.deepEqual(buildDataset(FEEDS).betas, []);
  const listed = betaList(dataset, "macos", NOW);
  assert.equal(listed.betas[0].daysSinceRelease, 1);
  assert.equal(listed.note, undefined);
  assert.match(betaList(dataset, "safari", NOW).note ?? "", /no beta for this platform/);
  assert.match(betaList(buildDataset(FEEDS), undefined, NOW).note ?? "", /no betas/);
});

test("deferral input and dates", () => {
  assert.equal(parseDeferral("14"), 14);
  assert.equal(parseDeferral(" 30 days"), 30);
  assert.equal(parseDeferral(90), 90);
  assert.equal(parseDeferral(""), undefined);
  assert.equal(parseDeferral(undefined), undefined);
  assert.equal(parseDeferral("0"), undefined);
  assert.equal(parseDeferral("none"), undefined);
  assert.throws(() => parseDeferral("91"), /1 to 90/);
  assert.throws(() => parseDeferral("soon"), /1 to 90/);

  // The dates SOFA's page shows for 27.3, released on 14 Dec 2026.
  assert.equal(deferredUntil("2026-12-14T00:00:00Z", 14), "2026-12-28");
  assert.equal(deferredUntil("2026-12-14T00:00:00Z", 30), "2027-01-13");
  assert.equal(deferredUntil("2026-12-14T00:00:00Z", 90), "2027-03-14");
  assert.equal(deferredUntil(undefined, 14), undefined);
  assert.equal(daysUntil("2026-12-28", NOW), 12);
  assert.equal(daysUntil("2026-12-14", NOW), -2);

  const timeline = deferralTimeline({ releaseDate: "2026-12-14T00:00:00Z" }, 21, NOW);
  assert.deepEqual(
    timeline.map((step) => `${step.days}:${step.date}:${step.inDays}`),
    [
      "7:2026-12-21:5",
      "14:2026-12-28:12",
      "21:2027-01-04:19",
      "30:2027-01-13:28",
      "60:2027-02-12:58",
      "90:2027-03-14:88",
    ],
  );
  assert.equal(deferralTimeline({ releaseDate: "2026-12-14T00:00:00Z" }, 14, NOW).length, 5);
});

test("deadlines", () => {
  assert.equal(parseDeadline("2026-12-20T08:30"), "2026-12-20T08:30:00");
  assert.equal(parseDeadline("2026-12-20 08:30:15"), "2026-12-20T08:30:15");
  assert.equal(parseDeadline("2026-12-20"), "2026-12-20T18:00:00");
  assert.equal(parseDeadline(" "), undefined);
  assert.throws(() => parseDeadline("next Friday"), /not a deadline/);
  assert.throws(() => parseDeadline("2026-13-45"), /not a deadline/);
  assert.equal(localDateTime(new Date(2026, 11, 20, 8, 5, 9)), "2026-12-20T08:05:09");
});

test("declarations and the install-tonight command match SOFA's planner", () => {
  assert.deepEqual(
    JSON.parse(
      enforcementDeclaration({ version: "27.3", deadline: "2026-12-20T18:00:00", detailsUrl: "https://example.com" }),
    ),
    {
      Type: "com.apple.configuration.softwareupdate.enforcement.specific",
      Payload: {
        TargetOSVersion: "27.3",
        TargetLocalDateTime: "2026-12-20T18:00:00",
        DetailsURL: "https://example.com",
      },
    },
  );
  assert.equal(
    JSON.parse(enforcementDeclaration({ version: "27.2.1", build: "26B8132", deadline: "x" })).Payload
      .TargetBuildVersion,
    "26B8132",
  );
  assert.deepEqual(JSON.parse(settingsDeclaration({})), {
    Type: "com.apple.configuration.softwareupdate.settings",
    Payload: { AutomaticActions: { Download: "AlwaysOn" } },
  });
  assert.deepEqual(JSON.parse(settingsDeclaration({ deferralDays: 14 })).Payload.Deferrals, { MinorPeriodInDays: 14 });
  assert.deepEqual(JSON.parse(settingsDeclaration({ deferralDays: 30, isUpgrade: true })).Payload.Deferrals, {
    MajorPeriodInDays: 30,
  });
  assert.equal(
    installTonightCommand(["MSU_UPDATE_26C62_patch_27.3_minor", "MSU_UPDATE_26C62_full_27.3_minor"]),
    [
      "sudo defaults write /Library/Preferences/com.apple.SoftwareUpdate AutoInstallProductKeys -array \\",
      "  MSU_UPDATE_26C62_patch_27.3_minor \\",
      "  MSU_UPDATE_26C62_full_27.3_minor",
      "sudo notifyutil -p com.apple.SoftwareUpdate.TriggerBackgroundCheck",
    ].join("\n"),
  );
});

test("plan for the newest release", () => {
  const plan = buildPlan(dataset, { version: "27.3", deferralDays: 14, deadline: "2027-01-10T18:00:00" }, NOW);
  assert.equal(plan.build, "26C62");
  assert.deepEqual(plan.available, ["update", "upgrade"]);
  assert.equal(plan.startFrom, "update");
  assert.equal(plan.fromMajor, "27");
  assert.deepEqual(
    plan.keys.map((key) => key.key),
    ["MSU_UPDATE_26C62_patch_27.3_minor", "MSU_UPDATE_26C62_full_27.3_minor"],
  );
  assert.equal(plan.visibleOn, "2026-12-28");
  assert.equal(plan.installableUntil, "2027-03-16");
  assert.deepEqual(plan.warnings, []);
  const enforcement = JSON.parse(plan.enforcement ?? "{}");
  assert.equal(enforcement.Payload.TargetOSVersion, "27.3");
  assert.equal(enforcement.Payload.DetailsURL, "https://support.apple.com/27.3");
  // The universal build is not pinned in the declaration.
  assert.equal(enforcement.Payload.TargetBuildVersion, undefined);
  assert.match(plan.installTonight ?? "", /MSU_UPDATE_26C62_full_27.3_minor\nsudo notifyutil/);

  const markdown = planMarkdown(plan);
  assert.match(markdown, /^# Update to macOS Golden Gate 27.3/);
  assert.match(markdown, /## 3 · Install tonight/);
  assert.match(markdown, /## 4 · Check a Mac/);
});

test("plan for an upgrade uses the major keys and defers major upgrades", () => {
  const plan = buildPlan(dataset, { version: "27.3", startFrom: "upgrade", deferralDays: 30 }, NOW);
  assert.equal(plan.fromMajor, "26");
  assert.deepEqual(
    plan.keys.map((key) => key.key),
    ["MSU_UPDATE_26C62_patch_27.3_major", "MSU_UPDATE_26C62_full_27.3_major"],
  );
  assert.deepEqual(JSON.parse(plan.settings).Payload.Deferrals, { MajorPeriodInDays: 30 });
  assert.equal(plan.enforcement, undefined);
  assert.match(planMarkdown(plan), /Set a deadline/);
});

test("plan warns about replaced releases, hardware builds and odd deadlines", () => {
  const replaced = buildPlan(dataset, { version: "27.2.1" }, NOW);
  assert.equal(replaced.build, "26B131");
  assert.deepEqual(replaced.builds, [
    { build: "26B131", macs: 2 },
    { build: "26B8132", macs: 1 },
  ]);
  assert.deepEqual(replaced.available, ["update"]);
  assert.match(replaced.warnings[0], /replaced by 27.3/);
  assert.match(replaced.warnings[1], /Build 26B131 is for 2 Mac models. Other builds of this release: 26B8132 \(1\)/);

  const hardware = buildPlan(dataset, { version: "27.2.1", build: "26B8132", deadline: "2026-12-01T10:00:00" }, NOW);
  assert.equal(JSON.parse(hardware.enforcement ?? "{}").Payload.TargetBuildVersion, "26B8132");
  assert.ok(hardware.warnings.some((warning) => /in the past/.test(warning)));

  const early = buildPlan(dataset, { version: "27.3", deferralDays: 30, deadline: "2026-12-20T10:00:00" }, NOW);
  assert.ok(early.warnings.some((warning) => /before the deferral ends \(2027-01-13\)/.test(warning)));

  const noUpgrade = buildPlan(dataset, { version: "27.2.1", startFrom: "upgrade" }, NOW);
  assert.equal(noUpgrade.startFrom, "update");
  assert.ok(noUpgrade.warnings.some((warning) => /no upgrade keys/.test(warning)));

  const noKeys = buildPlan(dataset, { version: "15.8.4" }, NOW);
  assert.equal(noKeys.installTonight, undefined);
  assert.ok(noKeys.warnings.some((warning) => /no product keys/.test(warning)));
  assert.match(planMarkdown(noKeys), /## 3 · Check a Mac/);

  assert.throws(
    () => buildPlan(dataset, { version: "28.0" }, NOW),
    /not in the SOFA feed. Newest releases: 27.3, 15.8.4/,
  );
  assert.throws(() => buildPlan(dataset, { version: "27.3", build: "26B131" }, NOW), /does not belong to macOS 27.3/);
});

test("updatePlan for the AI tool", () => {
  const plan = updatePlan(dataset, { deferralDays: 14, deadline: "2027-01-10" }, NOW);
  assert.equal(plan.version, "27.3");
  assert.equal(plan.macsStartOn, "27.x (update)");
  assert.equal(plan.offeredToDeferredDevicesOn, "2026-12-28");
  assert.equal(plan.installableUntilMovesForward, true);
  assert.equal(plan.productKeys.length, 2);
  assert.equal(JSON.parse(plan.ddmEnforcementDeclaration).Payload.TargetLocalDateTime, "2027-01-10T18:00:00");
  assert.equal(plan.deferralTimeline.length, 5);
  assert.equal(plan.warnings, undefined);
  assert.doesNotThrow(() => JSON.stringify(plan));

  assert.match(updatePlan(dataset, { version: "macOS 27.2.1" }, NOW).ddmEnforcementDeclaration, /Give a deadline/);
  assert.throws(() => updatePlan(dataset, { startFrom: "sideways" }, NOW), /update.*upgrade/);
  assert.throws(() => updatePlan(dataset, { deferralDays: 120 }, NOW), /1 to 90/);
  assert.throws(() => updatePlan(buildDataset({}), {}, NOW), /not available/);
});
