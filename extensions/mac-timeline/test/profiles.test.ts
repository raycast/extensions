import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import fs, { existsSync, mkdtempSync } from "node:fs";
import { chmod, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { isBookmarked, parseBookmarks, toggle } from "../src/lib/bookmarks";
import {
  buildTimeline,
  eventId,
  eventLabel,
  eventNote,
  filterEvents,
  keywords,
  settingNames,
  summary,
  TimelineEvent,
} from "../src/lib/events";
import { MONTHS } from "../src/lib/localDate";
import { ProfileChange, recordProfiles } from "../src/lib/profileChanges";
import { buildProfileEvents } from "../src/lib/profileEvents";
import { lockedProfileStore, Storage } from "../src/lib/profileLock";
import { createProfileLogParser, dateEntries } from "../src/lib/profileLog";
import { InstalledProfile, Inventory, parseInventory, parsePropertyList } from "../src/lib/profiles";
import {
  compareProfilesNow,
  loadProfiles,
  ProfileInputs,
  readProfileLog,
  recordInBackground,
} from "../src/lib/profileSources";
import { loadTimeline } from "../src/lib/sources";

const DAY = 24 * 60 * 60_000;
const NOW = new Date("2026-12-27T12:00:00Z");

const LOCKS = mkdtempSync(join(tmpdir(), "profile-locks-"));
after(() => rm(LOCKS, { recursive: true, force: true }));

function memoryStorage() {
  const entries = new Map<string, string>();
  const storage: Storage = {
    getItem: async (key) => entries.get(key),
    setItem: async (key, value) => void entries.set(key, value),
    removeItem: async (key) => void entries.delete(key),
  };
  return { storage, entries, stored: () => entries.get("profile-data") };
}

/** Storage in memory, behind the real lock. */
function memoryStore() {
  const memory = memoryStorage();
  const directory = mkdtempSync(join(LOCKS, "store-"));
  return { ...memory, directory, store: lockedProfileStore(memory.storage, directory) };
}

const line = (time: string, action: "Install" | "Remove" | "Update", profile: string, user = "<Computer>") =>
  `${time} mdmclient[1] [*] [0:MDMDaemon:<0x1>] === CPF_${action}Profile === ${profile} (user: ${user})` +
  (action === "Install" ? " (source: 'MDM')" : "");

const parseLog = (lines: string[], modified = NOW) => {
  const parser = createProfileLogParser("jane");
  lines.forEach(parser.addLine);
  return parser.finish(modified);
};

interface Options {
  uuid?: string;
  date?: string;
  data?: string;
  scope?: "device" | "user";
  payloads?: Record<string, unknown>[];
}

const payload = (data: string, identifier = "com.example.payload", type = "com.example.settings") => ({
  _name: type,
  spconfigprofile_payload_identifier: identifier,
  spconfigprofile_payload_data: data,
});

const profile = (name: string, options: Options = {}) => ({
  scope: options.scope ?? "device",
  node: {
    _name: name,
    _items: options.payloads ?? [payload(options.data ?? "{ a = 1; }")],
    spconfigprofile_profile_identifier: `com.example.${name.toLowerCase()}`,
    spconfigprofile_profile_uuid: options.uuid ?? "UUID-1",
    spconfigprofile_organization: "Example Org",
    spconfigprofile_install_source: "MDM",
    spconfigprofile_install_date: `Some day (${options.date ?? "2026-12-20 10:00:00"} +0000)`,
  },
});

const report = (...profiles: ReturnType<typeof profile>[]) =>
  JSON.stringify({
    SPConfigurationProfileDataType: (["device", "user"] as const).map((scope) => ({
      _name: `spconfigprofile_section_${scope}configprofiles`,
      _items: profiles.filter((item) => item.scope === scope).map((item) => item.node),
    })),
  });

const inventory = (...profiles: ReturnType<typeof profile>[]): Inventory => parseInventory(report(...profiles));

const inputs = (installed: Inventory, lines: string[] = [], now = NOW): ProfileInputs => ({
  readLog: async () => parseLog(lines, now),
  readInventory: async () => installed,
  now,
});

const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const newestFirst = (events: TimelineEvent[]) => [...events].sort((a, b) => b.date.getTime() - a.date.getTime());

test("reads names with parentheses, ignores updates and other users, and counts unreadable lines", () => {
  const { entries, skipped } = parseLog([
    line("Dec 10 10:00:00", "Install", "Fonts (old) / v:2 (com.example.fonts(a):x:UUID-1)"),
    line("Dec 10 10:00:01", "Update", "Fonts (com.example.fonts:UUID-1)"),
    line("Dec 10 10:00:02", "Install", "Mine (com.example.mine:UUID-2)", "jane"),
    line("Dec 10 10:00:03", "Install", "Setup (com.example.setup:UUID-3)", "_mbsetupuser"),
    line("Dec  9 10:00:04", "Remove", "no identifier"),
    "Dec 10 10:00:05 mdmclient[1] something else",
  ]);
  assert.equal(skipped, 1);
  assert.deepEqual(
    entries.map((entry) => [entry.name, entry.identifier, entry.uuid, entry.scope, entry.installSource]),
    [
      ["Fonts (old) / v:2", "com.example.fonts(a):x", "UUID-1", "Device", "MDM"],
      ["Mine", "com.example.mine", "UUID-2", "User", "MDM"],
    ],
  );
});

test("counts the years backwards from the date of the file", () => {
  const install = (time: string) => line(time, "Install", "A (com.example.a:U)");
  const { entries } = parseLog(
    [install("Feb 29 10:00:00"), install("Dec 31 10:00:00"), install("Jan  2 10:00:00"), install("Jan  1 09:00:00")],
    new Date(2027, 0, 5),
  );
  assert.deepEqual(
    entries.map((entry) => new Date(entry.wall).getUTCFullYear()),
    [2024, 2026, 2027, 2027],
  );
});

test("counts impossible dates as unreadable without moving the others", () => {
  const install = (time: string) => line(time, "Install", "A (com.example.a:U)");
  const { entries, skipped } = parseLog(
    [install("Dec 30 10:00:00"), install("Feb 30 10:00:00"), install("Apr 31 10:00:00"), install("Jan  2 10:00:00")],
    new Date(2027, 0, 5),
  );
  assert.equal(skipped, 2);
  assert.deepEqual(
    entries.map((entry) => new Date(entry.wall).toISOString()),
    ["2026-12-30T10:00:00.000Z", "2027-01-02T10:00:00.000Z"],
  );
  const leap = parseLog([install("Feb 29 10:00:00")], new Date(2027, 2, 1));
  assert.equal(leap.skipped, 0);
  assert.equal(new Date(leap.entries[0].wall).toISOString(), "2024-02-29T10:00:00.000Z");
  const century = parseLog([install("Feb 29 10:00:00")], new Date(2103, 2, 1));
  assert.equal(new Date(century.entries[0].wall).getUTCFullYear(), 2096);
});

test("takes the time zone from nearby installation dates, otherwise the local one", (t) => {
  const zone = process.env.TZ;
  process.env.TZ = "Europe/Berlin";
  t.after(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });
  // Written nine hours behind Berlin.
  const { entries } = parseLog([
    line("Oct 25 02:15:00", "Install", "B (com.example.b:UUID-1)"),
    line("Dec 10 01:12:29", "Install", "Anchor (com.example.anchor:UUID-1)"),
    line("Dec 10 01:13:56", "Remove", "B (com.example.b:UUID-1)"),
    line("Dec 20 10:00:00", "Remove", "B (com.example.b:UUID-1)"),
  ]);
  const installed = inventory(profile("Anchor", { date: "2026-12-10 09:12:30" })).profiles;
  const dated = dateEntries(entries, installed);
  assert.equal(dated.skipped, 1);
  assert.deepEqual(
    dated.entries.map((entry) => entry.date.toISOString()),
    ["2026-12-10T09:12:30.000Z", "2026-12-10T09:13:56.000Z", "2026-12-20T09:00:00.000Z"],
  );
  // A difference that is no time zone is no anchor.
  const unanchored = dateEntries(entries, inventory(profile("Anchor", { date: "2026-12-10 09:05:00" })).profiles);
  assert.equal(unanchored.entries[1].date.toISOString(), "2026-12-10T00:13:56.000Z");
});

test("reads the report and the old property list format", () => {
  const [device, user] = inventory(profile("A"), profile("B", { scope: "user" })).profiles;
  assert.deepEqual([device.scope, user.scope, device.payloads[0].type], ["Device", "User", "com.example.settings"]);
  assert.equal(device.installDate.toISOString(), "2026-12-20T10:00:00.000Z");
  assert.deepEqual(
    JSON.parse(
      JSON.stringify(
        parsePropertyList(
          '{ a = 1; "b.c" = ( { x = "y \\"z\\""; }, two ); d = <0a1b 2c>; e = {length = 2, bytes = 0x0a0b}; f = (); }',
        ),
      ),
    ),
    { a: "1", "b.c": [{ x: 'y "z"' }, "two"], d: "<0a1b 2c>", e: "{length = 2, bytes = 0x0a0b}", f: [] },
  );
  for (const broken of ["{ a = 1 }", "( a b )", "{ a = 1; } x", '"open']) {
    assert.equal(parsePropertyList(broken), undefined);
  }
  assert.throws(() => parseInventory("secret text"), { message: "The profile report is not valid" });
});

const SETTINGS = `{
  maxInactivity = 5; forcePIN = 1; idleTime = "Example Alpha"; minLength = 6; Applications = ( one, two ); pinHistory = 3;
  PayloadContent = { "com.example.app" = { Forced = ( { mcx_preference_settings = { tilesize = 2; }; } ); }; };
}`;
const CHANGED = `{
  maxInactivity = 7; forcePIN = 0; idleTime = "Example Beta"; minLength = 8; Applications = ( one, three ); customRegex = "Example Gamma";
  PayloadContent = { "com.example.app" = { Forced = ( { mcx_preference_settings = { tilesize = 4; }; } ); }; };
}`;

/** Every setting value of every stored state, which must all be hashes. */
const storedValues = (stored: string): string[] =>
  Object.values(JSON.parse(stored).scopes as Record<string, { profiles: { payloads: { settings: object }[] }[] }>)
    .flatMap((scope) => scope.profiles)
    .flatMap((item) => item.payloads)
    .flatMap((item) => Object.values(item.settings) as string[]);

const HASH = /^#[0-9a-f]{64}$/;

test("compares settings without keeping any value", async () => {
  const { store, stored } = memoryStore();
  await compareProfilesNow(store, inputs(inventory(profile("A", { data: SETTINGS }))));
  const changed = inventory(profile("A", { data: CHANGED, uuid: "UUID-2", date: "2026-12-27 12:30:00" }));
  const { events } = await loadProfiles(store, inputs(changed, [], later(60)));

  assert.doesNotMatch(
    stored()!,
    /Example (Alpha|Beta|Gamma)|\bone\b|\bthree\b|com\.example\.(app|payload)|before|after/,
  );
  for (const value of storedValues(stored()!)) assert.match(value, HASH);

  const [event] = newestFirst(events);
  const changes = event.profile!.changes!;
  assert.deepEqual(Object.fromEntries(settingNames(changes).map((name, index) => [name, changes[index].kind])), {
    "hidden name 1 › tilesize": "changed",
    Applications: "changed",
    customRegex: "added",
    forcePIN: "changed",
    idleTime: "changed",
    maxInactivity: "changed",
    minLength: "changed",
    pinHistory: "removed",
  });
  for (const setting of changes) assert.deepEqual(Object.keys(setting).sort(), ["kind", "path", "payload"]);
  assert.equal(eventLabel(event), "Profile Updated");
  assert.match(summary(event), /Profile Updated: A · 8 settings changed · Source: Installed Profiles$/);
  assert.match(eventNote(event), /Settings were compared between.*Values are never shown/);
  for (const word of ["com.example.a", "Org", "MDM"]) assert.ok(keywords(event).includes(word));
});

const PRIVATE = `{ reference = "23456789"; password = "1"; user = "Example User"; owner = { "test@example.invalid" = 0; }; }`;
const SECRETS = /23456789|Example User|example\.invalid|reference|password|\buser\b|owner|com\.example\.payload/;

test("keeps neither numbers nor names that a profile made up, also in lists and further details", async () => {
  const { store, stored } = memoryStore();
  const details = (value: string) => ({
    ...payload(PRIVATE, "com.example.payload"),
    spconfigprofile_other_info: [{ "other@example.invalid": value }],
  });
  const lists = `{ list = ( { "list@example.invalid" = 1; } ); Forced = ( { "forced@example.invalid" = 1; } ); }`;
  const first = profile("A", { payloads: [details("x"), payload(lists, "lists")] });
  await compareProfilesNow(store, inputs(inventory(first)));
  assert.doesNotMatch(stored()!, SECRETS);
  for (const value of storedValues(stored()!)) assert.match(value, HASH);

  const other = PRIVATE.replace("23456789", "23456780")
    .replace('"1"', '"0"')
    .replace("test@example.invalid", "new@example.invalid");
  const second = profile("A", {
    uuid: "UUID-2",
    payloads: [{ ...details("y"), spconfigprofile_payload_data: other }, payload(lists, "lists")],
  });
  const { added } = await recordProfiles(store, inventory(second), { now: later(1) });
  assert.doesNotMatch(stored()!, SECRETS);
  const changes = added[0].settings!;
  assert.deepEqual(changes.map((setting) => setting.kind).sort(), [
    "added",
    "changed",
    "changed",
    "changed",
    "removed",
  ]);
  // Different hidden names stay apart, and no hash is shown.
  const names = settingNames(changes);
  assert.equal(new Set(names).size, names.length);
  assert.doesNotMatch(names.join(), /[0-9a-f]{8}|example/);
});

const SALT = "ab".repeat(32);
const oldHash = (value: string) => `#${createHmac("sha256", SALT).update(JSON.stringify(value)).digest("hex")}`;

/** As the version before wrote it: plain numbers, all names and the values of changes readable. */
const OLD_DATA = JSON.stringify({
  salt: SALT,
  scopes: {
    Device: {
      takenAt: NOW.toISOString(),
      profiles: [
        {
          scope: "Device",
          identifier: "com.example.a",
          uuid: "UUID-1",
          name: "A",
          organization: "Example Org",
          installSource: "MDM",
          installDate: "2026-12-20T10:00:00.000Z",
          payloads: [
            {
              identifier: "com.example.payload",
              type: "com.example.settings",
              settings: {
                '["reference"]': "23456789",
                '["password"]': "1",
                '["user"]': oldHash("Example User"),
                '["owner","test@example.invalid"]': "0",
              },
            },
          ],
        },
      ],
    },
  },
  changes: [
    {
      id: "f0e1d2c3b4a59687",
      kind: "changed",
      scope: "Device",
      identifier: "com.example.b",
      uuid: "UUID-2",
      previousUuid: "UUID-1",
      name: "B",
      installDate: "2026-12-21T10:00:00.000Z",
      from: "2026-12-21T09:00:00.000Z",
      to: "2026-12-21T11:00:00.000Z",
      settings: [
        {
          payload: "com.example.settings",
          path: ["owner", "test@example.invalid"],
          kind: "changed",
          before: "7777777701",
          after: "7777777702",
        },
        { payload: "com.example.settings", path: ["Forced", "0", "idleTime"], kind: "added", after: "4711471147" },
      ],
    },
  ],
});

const failing = async (): Promise<Inventory> => {
  throw new Error("system_profiler failed");
};

async function oldStore() {
  const memory = memoryStore();
  await memory.storage.setItem("profile-data", OLD_DATA);
  return memory;
}

function assertMigrated(stored: string) {
  assert.doesNotMatch(stored, SECRETS);
  assert.doesNotMatch(stored, /77777777|4711471147|before|after/);
  const data = JSON.parse(stored);
  assert.equal(data.version, 2);
  assert.equal(data.salt, SALT);
  for (const value of storedValues(stored)) assert.match(value, HASH);
  // A hash is not hashed again.
  assert.ok(storedValues(stored).includes(oldHash("Example User")));
  const [change] = data.changes;
  assert.deepEqual({ ...change, settings: [] }, { ...JSON.parse(OLD_DATA).changes[0], settings: [] });
  assert.deepEqual(
    change.settings.map((setting: { kind: string }) => setting.kind),
    ["changed", "added"],
  );
  assert.deepEqual(change.settings[1].path, ["Forced", "0", "idleTime"]);
}

test("rewrites old data on first use, also when the report fails, and only once", async () => {
  const runs = [
    async (store: ReturnType<typeof memoryStore>["store"]) =>
      void (await loadProfiles(store, { ...inputs(inventory()), readInventory: failing })),
    (store: ReturnType<typeof memoryStore>["store"]) =>
      assert.rejects(recordInBackground(store, { ...inputs(inventory()), readInventory: failing })),
    (store: ReturnType<typeof memoryStore>["store"]) =>
      assert.rejects(compareProfilesNow(store, { ...inputs(inventory()), readInventory: failing })),
  ];
  for (const run of runs) {
    const { store, stored } = await oldStore();
    await run(store);
    assertMigrated(stored()!);
    const first = stored();
    await run(store);
    assert.equal(stored(), first);
  }
});

test("sees no change in untouched settings of old data", async () => {
  const { store, stored } = await oldStore();
  const same = inventory(profile("A", { data: PRIVATE, uuid: "UUID-3" }));
  const { added } = await recordProfiles(store, same, { now: later(1) });
  assert.deepEqual(
    added.map((item) => [item.kind, item.settings]),
    [["changed", []]],
  );
  assert.doesNotMatch(stored()!, SECRETS);
  assert.equal(JSON.parse(stored()!).changes.length, 2);
});

test("never shows old data readably, even if it cannot be rewritten", async () => {
  const memory = await oldStore();
  memory.storage.setItem = async () => {
    throw new Error("storage is full");
  };
  const { events, problems } = await loadProfiles(memory.store, inputs(inventory()));
  assert.ok(problems.some((problem) => problem.source === "Profile Comparison"));
  const shown = events.flatMap((event) => event.profile!.changes ?? []);
  assert.equal(shown.length, 2);
  assert.doesNotMatch(JSON.stringify(events), SECRETS);
  assert.doesNotMatch(JSON.stringify(events), /77777777|4711471147|before|after/);
});

test("shows full paths for names that would look alike", () => {
  const change = (path: string[]) => ({ payload: "com.example.p", path, kind: "changed" as const });
  assert.deepEqual(settingNames([change(["Forced", "0", "a"]), change(["a"]), change([])]), [
    "com.example.p › Forced › 0 › a",
    "com.example.p › a",
    "com.example.p",
  ]);
});

test("sees no change in another order or printing, and counts a broken payload as one value", async () => {
  const { store } = memoryStore();
  const one = payload("{ a = 1; b = 2; }", "one");
  const two = payload("broken {", "two");
  const first = profile("A", { payloads: [one, two] });
  const second = profile("B", { scope: "user" });
  await compareProfilesNow(store, inputs(inventory(first, second, profile("C"))));
  const reordered = inventory(profile("C"), second, profile("A", { payloads: [two, payload("{b=2;a=1;}", "one")] }));
  assert.deepEqual((await recordProfiles(store, reordered, { now: later(1) })).added, []);
  // Without a new installation date or UUID, a difference is not a change.
  const printed = inventory(profile("A", { data: "{ z = 1; }" }), second, profile("C"));
  assert.deepEqual((await recordProfiles(store, printed, { now: later(2) })).added, []);

  await compareProfilesNow(store, inputs(inventory(first, second, profile("C")), [], later(3)));
  const broken = profile("A", { date: "2026-12-27 12:00:00", payloads: [one, payload("broken }", "two")] });
  const { added } = await recordProfiles(store, inventory(broken, second, profile("C")), { now: later(4) });
  assert.deepEqual(
    added[0].settings!.map((setting) => [setting.kind, setting.path]),
    [["changed", []]],
  );
});

test("pairs payloads with new identifiers by their type if it occurs once", async () => {
  const { store } = memoryStore();
  await compareProfilesNow(store, inputs(inventory(profile("A", { payloads: [payload("{ a = 2; }", "old")] }))));
  const next = profile("A", { uuid: "UUID-2", payloads: [payload("{ a = 3; }", "new")] });
  const { added } = await recordProfiles(store, inventory(next), { now: later(1) });
  assert.deepEqual(
    added[0].settings!.map(({ kind }) => kind),
    ["changed"],
  );
});

test("keeps the last state of a scope that is suddenly empty or a report that failed", async () => {
  const { store, stored } = memoryStore();
  const both = inventory(profile("A"), profile("B", { scope: "user" }));
  await compareProfilesNow(store, inputs(both));
  const { added, problems } = await recordProfiles(store, inventory(profile("A")), { now: later(1) });
  assert.deepEqual([added, problems.length], [[], 1]);
  assert.equal(JSON.parse(stored()!).scopes.User.profiles.length, 1);

  const failed = await loadProfiles(store, {
    ...inputs(both, [], later(2)),
    readInventory: async () => {
      throw new Error("system_profiler failed");
    },
  });
  assert.deepEqual(
    failed.problems.map((problem) => problem.source),
    ["Installed Profiles"],
  );
  assert.equal(JSON.parse(stored()!).changes.length, 0);
});

test("records removals once, with and without a log entry", async () => {
  const { store, stored } = memoryStore();
  const logged = profile("Logged");
  const silent = profile("Silent");
  const kept = profile("Kept");
  await compareProfilesNow(store, inputs(inventory(logged, silent, kept)));
  const removal = line("Dec 27 12:30:00", "Remove", "Logged (com.example.logged:UUID-1)");
  const run = () => ({
    ...inputs(inventory(kept), [removal], later(120)),
    readLog: async () => {
      const entries = parseLog([removal], later(120)).entries;
      return { entries: entries.map((entry) => ({ ...entry, wall: wallOf(later(30)) })), skipped: 0 };
    },
  });
  const [first] = await Promise.all([loadProfiles(store, run()), loadProfiles(store, run())]);
  assert.equal(JSON.parse(stored()!).changes.length, 2);
  const removed = first.events.filter((event) => event.profile!.action === "removed");
  assert.deepEqual(removed.map((event) => [event.title, event.source]).sort(), [
    ["Logged", "Profile Log"],
    ["Silent", "Profile Comparison"],
  ]);
  const silentRemoval = removed.find((event) => event.title === "Silent")!;
  assert.deepEqual(silentRemoval.date, later(120));
  assert.match(eventNote(silentRemoval), /went missing between the reports/);
  assert.equal(eventLabel(silentRemoval), "Profile Removed");
  assert.deepEqual(first.problems, []);
});

/** The wall-clock time of an instant in the current zone, as the log parser gives it. */
const wallOf = (date: Date) => date.getTime() - date.getTimezoneOffset() * 60_000;

test("deletes what is older than 30 days and starts over", async () => {
  const { store, stored } = memoryStore();
  await compareProfilesNow(store, inputs(inventory(profile("A"), profile("B"))));
  await recordProfiles(store, inventory(profile("A")), { now: later(1) });
  assert.equal(JSON.parse(stored()!).changes.length, 1);
  const { added } = await recordProfiles(store, inventory(profile("C")), { now: new Date(NOW.getTime() + 32 * DAY) });
  assert.deepEqual([added, JSON.parse(stored()!).changes], [[], []]);
});

test("stores nothing until the comparison is turned on", async () => {
  const { store, stored } = memoryStore();
  await loadProfiles(store, inputs(inventory(profile("A"))));
  await recordInBackground(store, {
    ...inputs(inventory()),
    readInventory: async () => assert.fail("must not read while off"),
  });
  assert.equal(stored(), undefined);
  await compareProfilesNow(store, inputs(inventory(profile("A"))));
  await recordInBackground(store, inputs(inventory(profile("A"), profile("B")), [], later(1)));
  assert.equal(JSON.parse(stored()!).changes.length, 1);
});

test("labels installations by what is known and keeps IDs stable", async () => {
  const entry = (day: number, action: "Install" | "Remove", uuid: string) =>
    line(`Dec ${day} 10:00:00`, action, `A (com.example.a:${uuid})`);
  const lines = [
    entry(1, "Install", "UUID-1"),
    entry(2, "Install", "UUID-1"),
    entry(3, "Install", "UUID-2"),
    entry(4, "Remove", "UUID-2"),
    entry(5, "Install", "UUID-2"),
  ];
  const { store } = memoryStore();
  const installed = inventory(profile("A", { uuid: "UUID-2", date: "2026-12-05 10:00:00" }));
  const load = async (log = lines, current = installed, now = NOW) =>
    newestFirst((await loadProfiles(store, inputs(current, log, now))).events).reverse();
  const events = await load();
  assert.deepEqual(events.map(eventLabel), [
    "Profile Installed",
    "Profile Reinstalled or Updated",
    "Profile Updated",
    "Profile Removed",
    "Profile Installed",
  ]);
  assert.equal(new Set(events.map((event) => event.historyKey)).size, 1);
  assert.deepEqual(
    (await load()).map((event) => event.id),
    events.map((event) => event.id),
  );

  await compareProfilesNow(store, inputs(installed));
  const again = inventory(profile("A", { uuid: "UUID-2", date: "2026-12-27 12:30:00" }));
  const [last] = newestFirst(await load(lines, again, later(60)));
  assert.deepEqual([eventLabel(last), last.profile!.changes], ["Profile Reinstalled", []]);
});

test("works without a log, and keeps a compared installation after the next one", async () => {
  const { store } = memoryStore();
  const at = (time: string, value: number) => inventory(profile("A", { date: time, data: `{ a = ${value}; }` }));
  await compareProfilesNow(store, inputs(at("2026-12-20 10:00:00", 2)));
  const second = await loadProfiles(store, inputs(at("2026-12-27 12:10:00", 3), [], later(20)));
  const third = await loadProfiles(store, inputs(at("2026-12-27 12:30:00", 4), [], later(40)));
  assert.equal(second.events.length, 1);
  assert.equal(third.events.length, 2);
  assert.ok(third.events.some((event) => event.id === second.events[0].id));
  assert.deepEqual(third.events.map(eventLabel), ["Profile Updated", "Profile Updated"]);
});

test("a missing log or no profiles is no problem, and the timeline takes both", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "profiles-"));
  t.after(() => rm(directory, { recursive: true }));
  assert.deepEqual(await readProfileLog(join(directory, "missing.log"), "jane"), { entries: [], skipped: 0 });
  const path = join(directory, "MCXTools.log");
  await writeFile(path, line("Dec 10 10:00:00", "Install", "A (com.example.a:U)") + "\n");
  await utimes(path, NOW, NOW);
  assert.equal((await readProfileLog(path, "jane")).entries.length, 1);

  const { store } = memoryStore();
  const timeline = await loadTimeline(
    {
      "Install History": async () => ({ events: [], skipped: 0 }),
      "Restart Log": async () => ({ events: [], skipped: 0 }),
    },
    async () => [],
    () => loadProfiles(store, inputs({ profiles: [] as InstalledProfile[], skipped: 0, incomplete: [] })),
  );
  assert.deepEqual(
    timeline.problems.map((problem) => problem.source),
    ["Install History", "Restart Log"],
  );
});

const logFile = line("Dec 10 10:00:00", "Install", "A (com.example.a:UUID-1)") + "\n";

test(
  "a log only administrators can read is a note, and nothing is stored while the comparison is off",
  { skip: process.getuid?.() === 0 && "root reads every file" },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "profiles-"));
    t.after(() => rm(directory, { recursive: true }));
    const path = join(directory, "MCXTools.log");
    await writeFile(path, logFile);
    await chmod(path, 0o000);
    assert.deepEqual(await readProfileLog(path, "jane"), { entries: [], skipped: 0, denied: true });

    const { store, stored } = memoryStore();
    const installed = inventory(profile("A"));
    const load = () => loadProfiles(store, { ...inputs(installed), readLog: () => readProfileLog(path, "jane") });
    const noteOf = async () => {
      const { events, problems } = await load();
      assert.deepEqual(
        events.map((event) => [event.title, event.source]),
        [["A", "Installed Profiles"]],
      );
      assert.deepEqual(
        problems.map((problem) => [problem.source, problem.note]),
        [["Profile Log", "profiles"]],
      );
      assert.doesNotMatch(problems[0].message, /EACCES|EPERM|permission denied|MCXTools|\//);
      return problems[0].message;
    };

    assert.match(await noteOf(), /Turn on Compare Profile Settings[^.]*without the log\.$/);
    assert.equal(stored(), undefined);
    await compareProfilesNow(store, inputs(installed));
    assert.match(await noteOf(), /noticed by the profile comparison are still shown\.$/);
  },
);

test("another error of the log is still a problem", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "profiles-"));
  t.after(() => rm(directory, { recursive: true }));
  const { problems } = await loadProfiles(memoryStore().store, {
    ...inputs(inventory()),
    readLog: () => readProfileLog(directory, "jane"),
  });
  assert.deepEqual(
    problems.map((problem) => [problem.source, problem.note]),
    [["Profile Log", undefined]],
  );
  assert.match(problems[0].message, /^Could not be read: EISDIR/);
});

test("EPERM is not taken for missing admin rights", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "profiles-"));
  t.after(() => rm(directory, { recursive: true }));
  const path = join(directory, "MCXTools.log");
  await writeFile(path, logFile);
  t.mock.method(fs, "createReadStream", () => {
    throw Object.assign(new Error("operation not permitted"), { code: "EPERM" });
  });
  await assert.rejects(readProfileLog(path, "jane"), { code: "EPERM" });
});

/** A time as the log writes it, in the current zone, so that the tests work in any. */
const stamp = (date: Date) =>
  `${MONTHS[date.getMonth()]} ${String(date.getDate()).padStart(2)} ${date.toTimeString().slice(0, 8)}`;
const logged = (action: "Install" | "Remove", date: Date) => line(stamp(date), action, "A (com.example.a:UUID-1)");

const INSTALLED = new Date("2026-12-20T10:00:00Z");
const REINSTALLED = new Date("2026-12-24T10:00:00Z");
const A = profile("A");
const B = profile("B");

const withLog = async (installed: Inventory, lines: string[], store = memoryStore().store, now = NOW) =>
  (await loadProfiles(store, inputs(installed, lines, now))).events;
const withoutLog = async (installed: Inventory, store = memoryStore().store, now = NOW) =>
  (
    await loadProfiles(store, {
      ...inputs(installed, [], now),
      readLog: async () => ({ entries: [], skipped: 0, denied: true }),
    })
  ).events;

const isSet = (groups: string[][], event: TimelineEvent) => isBookmarked(event, groups);

test("a bookmark on an installation is found and removed with and without the log", async () => {
  const [full] = await withLog(inventory(A), [logged("Install", INSTALLED)]);
  const [reduced] = await withoutLog(inventory(A));
  assert.deepEqual([full.source, reduced.source], ["Profile Log", "Installed Profiles"]);
  assert.notEqual(full.id, reduced.id);

  for (const [set, other] of [
    [full, reduced],
    [reduced, full],
  ]) {
    const groups = toggle([], set);
    assert.ok(isSet(groups, set) && isSet(groups, other));
    assert.deepEqual(filterEvents([other], { range: "month", filter: "bookmarked", bookmarks: groups, now: NOW }), [
      other,
    ]);
    for (const event of [set, other]) assert.deepEqual(toggle(groups, event), []);
  }
});

test("a bookmark set without the log stays on that installation after the next one", async () => {
  const [before] = await withoutLog(inventory(A));
  const groups = toggle([], before);
  // The log is a few seconds off the date the report had.
  const events = await withLog(inventory(profile("A", { date: "2026-12-24 10:00:00" })), [
    logged("Install", new Date(INSTALLED.getTime() + 2000)),
    logged("Install", REINSTALLED),
  ]);
  assert.deepEqual(
    events.map((event) => [event.source, isSet(groups, event)]),
    [
      ["Profile Log", true],
      ["Profile Log", false],
    ],
  );
});

test("a bookmark on a removal is found with the log and with only the comparison", async () => {
  const { store } = memoryStore();
  await compareProfilesNow(store, inputs(inventory(A, B)));
  const removalIn = (events: TimelineEvent[]) => events.find((event) => event.profile!.action === "removed")!;
  const reduced = removalIn(await withoutLog(inventory(B), store, later(60)));
  const full = removalIn(await withLog(inventory(B), [logged("Remove", later(30))], store, later(60)));
  assert.deepEqual([reduced.source, full.source], ["Profile Comparison", "Profile Log"]);

  for (const [set, other] of [
    [reduced, full],
    [full, reduced],
  ]) {
    const groups = toggle([], set);
    assert.ok(isSet(groups, other));
    assert.deepEqual(toggle(groups, other), []);
  }
});

test("bookmarks of the old flat format still work and can be removed", async () => {
  const [event] = await withLog(inventory(A), [logged("Install", INSTALLED)]);
  assert.deepEqual(parseBookmarks(undefined), []);
  assert.deepEqual(parseBookmarks(JSON.stringify(["x", ["y", "z"]])), [["x"], ["y", "z"]]);
  const groups = parseBookmarks(JSON.stringify([event.id, "other"]));
  assert.ok(isSet(groups, event));
  assert.deepEqual(toggle(groups, event), [["other"]]);
});

test("stays off without writing anything or creating a lock", async () => {
  const memory = memoryStorage();
  const directory = join(LOCKS, "never-created");
  const store = lockedProfileStore(memory.storage, directory);
  await loadProfiles(store, inputs(inventory(A), [logged("Install", INSTALLED)]));
  await recordInBackground(store, inputs(inventory(A)));
  await assert.rejects(compareProfilesNow(store, { ...inputs(inventory()), readInventory: failing }));
  assert.equal(memory.entries.size, 0);
  assert.equal(existsSync(directory), false);
});

const gate = () => {
  let open = () => {};
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open, opened };
};

test("a deletion waits for a run that has read the data and is about to write it", async () => {
  const memory = memoryStorage();
  const directory = mkdtempSync(join(LOCKS, "race-"));
  const [reached, proceed] = [gate(), gate()];
  let delayed = false;
  const slow: Storage = {
    ...memory.storage,
    setItem: async (key, value) => {
      if (delayed) {
        reached.open();
        await proceed.opened;
      }
      await memory.storage.setItem(key, value);
    },
  };
  const background = lockedProfileStore(slow, directory);
  const timeline = lockedProfileStore(memory.storage, directory);
  await compareProfilesNow(background, inputs(inventory(A)));

  delayed = true;
  const run = recordInBackground(background, inputs(inventory(A, B), [], later(1)));
  await reached.opened;
  let deleted = false;
  const deletion = timeline.delete().then(() => (deleted = true));
  await sleep(300);
  assert.equal(deleted, false);
  proceed.open();
  await Promise.all([run, deletion]);
  assert.equal(memory.stored(), undefined);

  await recordInBackground(background, { ...inputs(inventory()), readInventory: failing });
  await loadProfiles(timeline, inputs(inventory(A), [], later(2)));
  assert.equal(memory.stored(), undefined);
});

test("data deleted while a report is read stays deleted, also for turning the comparison on", async () => {
  const { store, stored, storage, directory } = memoryStore();
  const other = lockedProfileStore(storage, directory);
  const deleting = (first?: () => Promise<unknown>) => ({
    ...inputs(inventory(A), [], later(1)),
    readInventory: async () => {
      await first?.();
      await other.delete();
      return inventory(A, B);
    },
  });
  const enable = () => compareProfilesNow(other, inputs(inventory(A)));
  for (const run of [recordInBackground, loadProfiles]) {
    await enable();
    await run(store, deleting());
    assert.equal(stored(), undefined);
  }
  await enable();
  await assert.rejects(compareProfilesNow(store, deleting()), /deleted in the meantime/);
  assert.equal(stored(), undefined);
  // It was off when this one started, and turned on and off again before it wrote.
  await assert.rejects(compareProfilesNow(store, deleting(enable)), /deleted in the meantime/);
  assert.equal(stored(), undefined);
  // A later decision to turn it on counts.
  await compareProfilesNow(store, inputs(inventory(A)));
  assert.ok(stored());
});

test("two handles to the lock take turns, and a failing task releases it", async () => {
  const { store, storage, directory } = memoryStore();
  const other = lockedProfileStore(storage, directory);
  const order: string[] = [];
  const task = (name: string) => async () => {
    order.push(`${name} starts`);
    await sleep(50);
    order.push(`${name} ends`);
  };
  await Promise.all([store.exclusive(task("a")), other.exclusive(task("b"))]);
  assert.equal(order[1], order[0].replace("starts", "ends"));

  const failure = store.exclusive(async () => {
    throw new Error("broken");
  });
  await assert.rejects(failure, { message: "broken" });
  assert.equal(existsSync(join(directory, "profile-data.lock")), false);
  await lockedProfileStore(storage, directory, { retries: 0, factor: 1, minTimeout: 0, maxTimeout: 0 }).delete();
});

test("does not write under a lock that may have been taken over", async (t) => {
  const { store, stored } = memoryStore();
  const late = store.exclusive(async (access) => {
    const now = Date.now();
    t.mock.method(Date, "now", () => now + 60_000);
    await access.write("late");
  });
  await assert.rejects(late, /expired/);
  assert.equal(stored(), undefined);
});

test("another process holds the lock, and one that crashed does not keep it", async (t) => {
  const { storage, directory } = memoryStore();
  const store = lockedProfileStore(storage, directory, { retries: 0, factor: 1, minTimeout: 0, maxTimeout: 0 });
  const script = `
    const { lockedProfileStore } = require(process.argv[1]);
    setInterval(() => {}, 1000);
    lockedProfileStore({}, process.argv[2]).exclusive(() => {
      process.stdout.write("locked");
      return new Promise(() => {});
    });
  `;
  const child = spawn(process.execPath, ["-e", script, join(__dirname, "../src/lib/profileLock.js"), directory]);
  t.after(() => child.kill("SIGKILL"));
  await once(child.stdout, "data");
  await assert.rejects(store.delete(), /in use by another run/);

  const exited = once(child, "exit");
  child.kill("SIGKILL");
  await exited;
  const lock = join(directory, "profile-data.lock");
  assert.ok(existsSync(lock));
  // As if the time after which a lock counts as abandoned had passed.
  const past = new Date(Date.now() - 60_000);
  await utimes(lock, past, past);
  await store.delete();
  assert.equal(existsSync(lock), false);
});

const secondsIn = (seconds: number) => new Date(INSTALLED.getTime() + seconds * 1000);
/** As the report writes dates. */
const reportDate = (date: Date) => date.toISOString().slice(0, 19).replace("T", " ");
const reinstalled = (seconds: number) => inventory(profile("A", { date: reportDate(secondsIn(seconds)) }));
const formerId = (date: Date, action = "installed") =>
  eventId("profile", stamp(date), action, "com.example.a", "UUID-1");
const installedIds = (scope: string, seconds: number[]) =>
  seconds.map((s) => eventId("profile-installed", scope, "com.example.a", "UUID-1", secondsIn(s).toISOString()));
/** The group an older version stored for an installation in the log. */
const oldGroup = (scope = "Device") => [formerId(INSTALLED), ...installedIds(scope, [-3, -2, -1, 0, 1, 2, 3])];
const marked = (events: TimelineEvent[], groups: string[][]) => events.filter((event) => isSet(groups, event));

/** Each event can be bookmarked, filtered and removed without touching the others. */
function assertSeparate(events: TimelineEvent[]) {
  for (const event of events) {
    const groups = toggle([], event);
    assert.deepEqual(marked(events, groups), [event]);
    assert.deepEqual(filterEvents(events, { range: "month", filter: "bookmarked", bookmarks: groups, now: NOW }), [
      event,
    ]);
    assert.deepEqual(toggle(groups, event), []);
    for (const other of events.filter((item) => item !== event)) assert.equal(toggle(groups, other).length, 2);
    // No range of possible dates is stored.
    assert.ok(groups[0].length <= 3);
  }
}

test("keeps simultaneous entries of the computer and the user apart", async () => {
  const lines = (["Install", "Remove"] as const).flatMap((action) =>
    ["<Computer>", "jane"].map((user) => line(stamp(INSTALLED), action, "A (com.example.a:UUID-1)", user)),
  );
  const events = buildTimeline(await withLog(inventory(), lines));
  assert.equal(events.length, 4);
  assertSeparate(events);

  // The ID they shared before says nothing about which was meant.
  assert.deepEqual(marked(events, [[formerId(INSTALLED)], [formerId(INSTALLED, "removed")]]), []);
  // The dates in an older group do.
  assert.deepEqual(
    marked(events, [oldGroup("User")]).map((event) => [event.profile!.scope, event.profile!.action]),
    [["User", "installed"]],
  );
  // Without the other scope the former ID is unambiguous.
  const alone = buildTimeline(await withLog(inventory(), [lines[0], lines[2]]));
  for (const action of ["installed", "removed"]) {
    const groups = [[formerId(INSTALLED, action)]];
    assert.deepEqual(
      marked(alone, groups).map((event) => event.profile!.action),
      [action],
    );
    assert.deepEqual(toggle(groups, marked(alone, groups)[0]), []);
  }
});

test("a bookmark marks only one of two installations a few seconds apart", async () => {
  const lines = [logged("Install", INSTALLED), logged("Install", secondsIn(5))];
  for (const installed of [inventory(), reinstalled(5), reinstalled(6)]) {
    const events = buildTimeline(await withLog(installed, lines));
    assert.equal(events.length, 2);
    assertSeparate(events);
  }
  // Set while the log could not be read, and the other way round.
  const [second, first] = buildTimeline(await withLog(reinstalled(5), lines));
  const [current] = await withoutLog(reinstalled(5));
  assert.deepEqual(marked([first, second], toggle([], current)), [second]);
  assert.ok(isSet(toggle([], second), current));
  assert.ok(!isSet(toggle([], first), current));
});

test("a date from without the log goes to the closest installation, or to none", async () => {
  const load = async (seconds: number) =>
    buildTimeline(await withLog(inventory(), [logged("Install", INSTALLED), logged("Install", secondsIn(seconds))]));
  const [current] = await withoutLog(reinstalled(1));
  const groups = toggle([], current);
  const [later, earlier] = await load(3);
  assert.deepEqual(marked([later, earlier], groups), [earlier]);
  assert.deepEqual(toggle(groups, earlier), []);
  assert.deepEqual(marked(await load(2), groups), []);
});

test("an older bookmark stays on its installation when a second one appears nearby", async () => {
  const lines = [logged("Install", INSTALLED)];
  const [alone] = await withLog(inventory(A), lines);
  for (const groups of [[oldGroup()], toggle([], alone)]) {
    assert.ok(isSet(groups, alone));
    for (const installed of [inventory(), reinstalled(2)]) {
      const events = buildTimeline(await withLog(installed, [...lines, logged("Install", secondsIn(2))]));
      assert.deepEqual(
        marked(events, groups).map((event) => event.id),
        [alone.id],
      );
      assert.deepEqual(toggle(groups, marked(events, groups)[0]), []);
    }
  }
});

test("comparisons go to the installation with their UUID, the exact or closest one", () => {
  const entry = (seconds: number, uuid = "UUID-1") => ({
    ...parseLog([line(stamp(secondsIn(seconds)), "Install", `A (com.example.a:${uuid})`)]).entries[0],
    date: secondsIn(seconds),
  });
  const change = (kind: ProfileChange["kind"], seconds: number, uuid: string): ProfileChange => ({
    id: `${kind}-${seconds}-${uuid}`,
    kind,
    scope: "Device",
    identifier: "com.example.a",
    uuid,
    name: "A",
    installDate: secondsIn(seconds).toISOString(),
    from: secondsIn(-60).toISOString(),
    to: secondsIn(60).toISOString(),
    settings: kind === "changed" ? [] : undefined,
  });
  const compared = (events: TimelineEvent[]) =>
    events.map((event) => [event.source, event.profile!.uuid, Boolean(event.profile!.window)]);

  const other = buildProfileEvents([entry(0)], [], [change("changed", 1, "UUID-2"), change("removed", 0, "UUID-2")]);
  assert.deepEqual(compared(other), [
    ["Profile Log", "UUID-1", false],
    ["Profile Comparison", "UUID-2", true],
    ["Profile Comparison", "UUID-2", true],
  ]);
  for (const [seconds, index] of [
    [0, 0],
    [2, 1],
  ]) {
    const events = buildProfileEvents([entry(0), entry(2)], [], [change("changed", seconds, "UUID-1")]);
    assert.deepEqual(
      events.map((event) => Boolean(event.profile!.window)),
      [index === 0, index === 1],
    );
  }
});

test("the note on an unreadable log promises no profiles if the report fails", async () => {
  const denied = async () => ({ entries: [], skipped: 0, denied: true });
  const { problems } = await loadProfiles(memoryStore().store, {
    ...inputs(inventory()),
    readLog: denied,
    readInventory: failing,
  });
  const note = problems.find((problem) => problem.note)!.message;
  assert.match(note, /installed profiles could not be read either/);
  assert.doesNotMatch(note, /administrator|still shown with/i);
});
