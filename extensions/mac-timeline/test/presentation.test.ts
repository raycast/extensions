import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildTimeline,
  eventLabel,
  keywords,
  ProfileDetails,
  SettingChange,
  summary,
  TimelineEvent,
  versionText,
} from "../src/lib/events";
import { comparisonMarkdown, listVersion } from "../src/lib/presentation";

const software = (version?: string, extra: Partial<TimelineEvent> = {}): TimelineEvent => ({
  id: `sample-${version}`,
  date: new Date(2026, 11, 1, 10, 0),
  kind: "package",
  category: "software",
  title: "Sample",
  source: "Install History",
  packageIds: ["com.example.sample"],
  version,
  ...extra,
});

const setting = (name: string, kind: SettingChange["kind"] = "changed"): SettingChange => ({
  payload: "com.example.settings",
  path: [name],
  kind,
});

const profile = (changes?: SettingChange[], extra: Partial<ProfileDetails> = {}, title = "Sample Profile") =>
  ({
    id: "profile",
    date: new Date(2026, 11, 1, 10, 0),
    kind: "profile",
    category: "profiles",
    title,
    source: "Profile Comparison",
    packageIds: [],
    profile: {
      label: "Profile Updated",
      action: "installed",
      identifier: "com.example.profile",
      scope: "Device",
      uuid: "00000000-0000-0000-0000-000000000002",
      changes,
      window: { from: new Date(2026, 10, 30, 9, 0), to: new Date(2026, 11, 1, 11, 0) },
      ...extra,
    },
  }) satisfies TimelineEvent;

test("shows only short versions in a row, never a cut one", () => {
  for (const version of ["1", "4.9.0", "5298", "26.5.10", "1.0b1", "2-rc1"]) {
    assert.equal(listVersion(software(version)), version);
  }
  const long = ["24.11.0.20261216.1847-enterprise.2", "10.15.22", "1.0-beta", "1.0 (7)", "1.0MW", "１.２", "latest"];
  for (const version of long) assert.equal(listVersion(software(version)), undefined, version);
  assert.equal(listVersion(software()), undefined);
  assert.equal(listVersion(software("27.4", { kind: "macos", category: "system" })), undefined);
});

test("keeps a version hidden from the row in full everywhere else", () => {
  const version = "24.11.0.20261216.1847-enterprise.2";
  const older = "24.11.0.20261116.1200-enterprise.1";
  const [latest] = buildTimeline([
    software(older, { compareKey: "sample", date: new Date(2026, 10, 1) }),
    software(version, { compareKey: "sample" }),
  ]);
  assert.equal(listVersion(latest), undefined);
  assert.equal(latest.version, version);
  assert.equal(versionText(latest), `${older} → ${version}`);
  assert.ok(summary(latest).includes(`Sample ${older} → ${version}`));
  assert.ok(keywords(latest).includes(version));
  assert.equal(eventLabel(latest), "Version Changed");
});

test("puts the changed settings before the note and the profile details", () => {
  const event = profile([setting("first"), setting("second", "added"), setting("third", "removed")], {
    organization: "Example Org",
    installSource: "MDM",
  });
  const markdown = comparisonMarkdown(event)!;
  assert.ok(
    markdown.startsWith(
      "## Sample Profile\n\nProfile Updated · 3 settings changed\n\n| Setting | Change |\n| --- | --- |\n" +
        "| first | Changed |\n| second | Added |\n| third | Removed |\n\nSettings were compared between " +
        "the reports of 2026-11-30 09:00 and 2026-12-01 11:00.",
    ),
  );
  assert.ok(
    markdown.endsWith(
      "\n\n- **Time:** 2026-12-01 10:00\n- **Source:** Profile Comparison\n- **Scope:** Device\n" +
        "- **Organization:** Example Org\n- **Install Source:** MDM\n- **Profile ID:** com.example.profile\n" +
        "- **UUID:** 00000000-0000-0000-0000-000000000002",
    ),
  );
  const bare = comparisonMarkdown(profile([setting("first")], { uuid: undefined }))!;
  assert.doesNotMatch(bare, /Organization|Install Source|UUID|undefined/);
});

test("counts all changed settings and lists at most 30", () => {
  const many = (count: number) =>
    comparisonMarkdown(profile(Array.from({ length: count }, (_, index) => setting(`name${index}`))))!;
  assert.match(many(1), /Profile Updated · 1 setting changed\n/);
  assert.doesNotMatch(many(30), /more/);
  const long = many(32);
  assert.match(long, /32 settings changed/);
  assert.equal(long.match(/^\| name\d+ \|/gm)?.length, 30);
  assert.match(long, /\| name29 \| Changed \|\n\n…and 2 more\n\nSettings were compared/);
});

test("leaves the detail of events without changed settings as it was", () => {
  for (const event of [profile(), profile([]), software("1")]) assert.equal(comparisonMarkdown(event), undefined);
});

test("escapes every name and shows no hash, former UUID or value", () => {
  const hidden = `#${"a".repeat(64)}`;
  const event = profile(
    [setting("pipe|and\nnewline"), setting(hidden)],
    {
      identifier: "com.example.my_profile",
      organization: "<img src=x>\n## **Org**",
      installSource: "[link](https://example.com)",
      previousUuid: "00000000-0000-0000-0000-000000000001",
    },
    "*Title* | `code`",
  );
  const markdown = comparisonMarkdown(event)!;
  assert.ok(markdown.startsWith("## \\*Title\\* \\| \\`code\\`\n"));
  assert.ok(markdown.includes("| pipe\\|and newline | Changed |\n| hidden name 1 | Changed |"));
  assert.ok(markdown.includes("- **Organization:** \\<img src=x\\> \\#\\# \\*\\*Org\\*\\*\n"));
  assert.ok(markdown.includes("- **Install Source:** \\[link\\](https://example.com)\n"));
  assert.ok(markdown.includes("- **Profile ID:** com.example.my\\_profile\n"));
  assert.doesNotMatch(markdown, /[0-9a-f]{64}|000000000001/);
});
