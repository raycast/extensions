// Run with: npx tsx src/periodic-script.test.ts
// Runs the script behind ⇧⌘D, ⇧⌘W and ⇧⌘M against an in-memory vault. The paths and the notes it
// makes come from Plainday's own code, not copies: its JumpToDate, PeriodicNotes and the classes they
// call, read from obsidian-pm's `main` (vault-stand-in.ts), with Obsidian's own moment. The script
// finds them on Plainday's global (SYSTEM).
import assert from "node:assert/strict";
import { PERIODIC_SCRIPT } from "./periodic-script";
import { OBSIDIAN_PM, OBSIDIAN_PM_REF, obsidianMoment } from "./vault-code";
import { PLANNER, StandInVault, TEMPLATES, fileAt, ranTemplate, standInVault } from "./vault-stand-in";

const moment = obsidianMoment();

const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor;
const script = new AsyncFunction("args", "app", "window", PERIODIC_SCRIPT);

/** The global the vault's classes are on while the cases run */
const GLOBALS = ["plainday"] as const;
let current: (typeof GLOBALS)[number] = GLOBALS[0];

type Kind = "daily" | "weekly" | "monthly";
const KINDS: Kind[] = ["daily", "weekly", "monthly"];

/**
 * ⇧⌘D, ⇧⌘W or ⇧⌘M on `date`. A dry run says which note it would open and does nothing. The
 * window holds the vault's classes under `current`, unless a case gives its own.
 */
async function press(
  v: StandInVault,
  kind: Kind,
  date: string,
  { dryRun = false, window = undefined as object | undefined } = {},
) {
  const win = window ?? Object.assign(v.window, { [current]: v.classes });
  // (spread: the result can be an object from a vault class)
  return { ...(await script({ date, kind, dryRun }, v.app, win)) };
}

const DAY = "2026-11-10";
const SUNDAY = "2026-11-08";
const NEW_YEAR = "2027-01-01";
const PATHS: { [kind in Kind]: string } = {
  daily: "Planner/days/2026-11-10.md",
  weekly: "Planner/weeks/2026w46.md",
  monthly: "Planner/months/2026-11.md",
};
const TEMPLATE: { [kind in Kind]: string } = { daily: "Daily Note", weekly: "Weekly Note", monthly: "Monthly Note" };
/** The alias Plainday gives each note, above what its template adds */
const ALIAS: { [kind in Kind]: string } = {
  daily: "11/10/26 Tuesday",
  weekly: "Week of 11/8/26",
  monthly: "November 2026",
};
const nameOf = (path: string) => fileAt(path).basename;

const cases: [string, () => Promise<void>][] = [
  [
    "each kind opens its note that exists, and makes or changes nothing",
    async () => {
      const notes = Object.fromEntries(KINDS.map((k) => [PATHS[k], `# ${k}`]));
      for (const kind of KINDS) {
        const v = standInVault(notes);
        const before = new Map(v.text);
        assert.deepEqual(await press(v, kind, DAY), { status: "opened", name: nameOf(PATHS[kind]) });
        assert.deepEqual([v.opened, v.created, v.notices], [[PATHS[kind]], [], []]);
        assert.deepEqual(v.text, before);
      }
    },
  ],
  [
    "each kind makes its missing note at the vault's path, from its template, then opens it",
    async () => {
      for (const kind of KINDS) {
        const v = standInVault();
        assert.deepEqual(await press(v, kind, DAY), { status: "created", name: nameOf(PATHS[kind]) });
        assert.deepEqual([v.created, v.opened, v.notices], [[PATHS[kind]], [PATHS[kind]], []]);
        assert.equal(v.text.get(PATHS[kind]), `---\naliases: ${ALIAS[kind]}\n${ranTemplate(TEMPLATE[kind])}---\n`);
        // Templater's own trigger is held off, so the note isn't filled a second time
        assert.ok(v.pending.has(PATHS[kind]));
      }
    },
  ],
  [
    "with Templater off, each kind makes its note from a template with {{title}}, and leaves out one with Templater code",
    async () => {
      for (const kind of KINDS) {
        const template = `${TEMPLATES}/${TEMPLATE[kind]}.md`;
        const plain = standInVault({ [template]: "# {{title}}\n" }, { templater: false });
        assert.deepEqual(await press(plain, kind, DAY), { status: "created", name: nameOf(PATHS[kind]) });
        assert.deepEqual([plain.created, plain.opened, plain.notices], [[PATHS[kind]], [PATHS[kind]], []]);
        const text = plain.text.get(PATHS[kind])!;
        assert.ok(text.includes(ALIAS[kind]) && text.endsWith(`# ${nameOf(PATHS[kind])}\n`), text);

        const coded = standInVault({}, { templater: false });
        assert.deepEqual(await press(coded, kind, DAY), { status: "created", name: nameOf(PATHS[kind]) });
        assert.ok(!coded.text.get(PATHS[kind])!.includes("<%"));
        assert.match(coded.notices.join(), /Templater is off/);
      }
    },
  ],
  [
    "pressed again, each kind opens the note it made, with no second copy",
    async () => {
      for (const kind of KINDS) {
        const v = standInVault();
        await press(v, kind, DAY);
        assert.deepEqual(await press(v, kind, DAY), { status: "opened", name: nameOf(PATHS[kind]) });
        assert.deepEqual([v.created, v.opened], [[PATHS[kind]], [PATHS[kind], PATHS[kind]]]);
      }
    },
  ],
  [
    "the Sunday 11/8 is in the same week as 11/10, and 1/1/27 in 2027w01, as the vault counts weeks",
    async () => {
      const v = standInVault();
      assert.equal((await press(v, "weekly", SUNDAY, { dryRun: true })).path, PATHS.weekly);
      assert.equal((await press(v, "weekly", NEW_YEAR, { dryRun: true })).path, "Planner/weeks/2027w01.md");
      assert.equal((await press(v, "monthly", NEW_YEAR, { dryRun: true })).path, "Planner/months/2027-01.md");
    },
  ],
  [
    "a vault with other daily notes settings, Notebook Navigator patterns and locale gets its own paths",
    async () => {
      // British weeks start on Monday, so the Sunday 11/8 closes the week before 11/10's
      const settings = {
        daily: { folder: "Journal/Daily", format: "DD.MM.YYYY", template: `${TEMPLATES}/Daily Note.md` },
        navigator: {
          ...PLANNER.navigator,
          vaultProfiles: [{ periodicNotesFolder: "Journal" }],
          calendarCustomWeekPattern: "[Weekly]/gggg-[W]ww",
          calendarCustomMonthPattern: "[Monthly]/MMMM YYYY",
          calendarLocale: "en-gb",
        },
      };
      const v = standInVault({}, { settings });
      const paths = async (date: string) =>
        Promise.all(KINDS.map(async (kind) => (await press(v, kind, date, { dryRun: true })).path));
      assert.deepEqual(await paths(DAY), [
        "Journal/Daily/10.11.2026.md",
        "Journal/Weekly/2026-W46.md",
        "Journal/Monthly/November 2026.md",
      ]);
      assert.deepEqual(await paths(SUNDAY), [
        "Journal/Daily/08.11.2026.md",
        "Journal/Weekly/2026-W45.md",
        "Journal/Monthly/November 2026.md",
      ]);
      // and a missing one is made there
      assert.deepEqual(await press(v, "weekly", DAY), { status: "created", name: "2026-W46" });
      assert.deepEqual(v.created, ["Journal/Weekly/2026-W46.md"]);
    },
  ],
  [
    "a dry run says which note it would open and whether it exists, and opens, makes or changes nothing",
    async () => {
      const v = standInVault({ [PATHS.daily]: "# daily" });
      const before = new Map(v.text);
      const folders = new Set(v.folders);
      for (const kind of KINDS) {
        const exists = kind === "daily";
        assert.deepEqual(await press(v, kind, DAY, { dryRun: true }), { status: "dry", path: PATHS[kind], exists });
      }
      assert.deepEqual([v.opened, v.created, v.notices], [[], [], []]);
      assert.deepEqual([v.text, v.folders], [before, folders]);
    },
  ],
  [
    "a Plainday too old to have JumpToDate gets an error saying to update it, and nothing is opened or made",
    async () => {
      const v = standInVault();
      delete v.classes.JumpToDate;
      for (const kind of KINDS) {
        const r = await press(v, kind, DAY);
        assert.match(String(r.error), /update Plainday/);
      }
      assert.deepEqual([v.opened, v.created], [[], []]);
    },
  ],
  [
    "a Plainday from before openNote, which has target and create, gets the same error, and nothing is opened or made",
    async () => {
      const v = standInVault();
      const jump = v.classes.JumpToDate as { [method: string]: unknown };
      jump.openNote = undefined;
      assert.deepEqual([typeof jump.target, typeof jump.create], ["function", "function"]);
      for (const kind of KINDS) {
        const r = await press(v, kind, DAY);
        assert.match(String(r.error), /update Plainday/);
      }
      assert.deepEqual([v.opened, v.created], [[], []]);
    },
  ],
  [
    "Plainday makes and opens the note inside one record of its own, which ⌘Z takes back, in the tab it opens in",
    async () => {
      for (const kind of KINDS) {
        const v = standInVault();
        const records: { name: string; leaf: unknown; opened: string[]; created: string[] }[] = [];
        v.classes.Undo = {
          async outside(name: string, leaf: unknown, run: () => Promise<unknown>) {
            assert.deepEqual([v.opened, v.created], [[], []]);
            const result = await run();
            records.push({ name, leaf, opened: [...v.opened], created: [...v.created] });
            return result;
          },
        };
        await press(v, kind, DAY);
        assert.equal(records.length, 1);
        assert.ok(records[0].leaf);
        assert.deepEqual([records[0].opened, records[0].created], [[PATHS[kind]], [PATHS[kind]]]);
      }
    },
  ],
];

/** Cases about the globals themselves, run once */
const once: [string, () => Promise<void>][] = [
  [
    "without Plainday's global, the script says so and opens and makes nothing, whatever CustomJS's holds",
    async () => {
      const v = standInVault();
      const r = await press(v, "daily", DAY, { window: { moment, customJS: v.classes } });
      assert.deepEqual(r, { error: "Plainday isn't loaded in Obsidian" });
      assert.deepEqual([v.opened, v.created], [[], []]);
    },
  ],
];

(async () => {
  let failed = 0;
  const run = async (name: string, check: () => Promise<void>) => {
    try {
      await check();
      console.log("ok  ", name);
    } catch (e) {
      failed++;
      console.log("FAIL", name, "\n     ", (e as Error).message.split("\n").join("\n      "));
    }
  };
  for (const g of GLOBALS) {
    current = g;
    for (const [name, check] of cases) await run(`[${g}] ${name}`, check);
  }
  for (const [name, check] of once) await run(name, check);
  console.log(`\n(Obsidian PM at ${OBSIDIAN_PM_REF} in ${OBSIDIAN_PM}, Obsidian's moment ${moment.version})`);
  process.exit(failed ? 1 : 0);
})();
