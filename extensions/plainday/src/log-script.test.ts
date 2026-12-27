// Run with: npx tsx src/log-script.test.ts
// Runs Open Log Note's script against an in-memory vault with Plainday's real classes, read from
// obsidian-pm's `main` (vault-stand-in.ts): EventLog.openLog, which the script calls, and those it
// calls. So a change to how Plainday finds an event's line, or fills and files its log, shows up
// here. The script finds the classes on Plainday's global (SYSTEM).
import assert from "node:assert/strict";
import { LOG_SCRIPT, SYSTEM, createdLogMessage } from "./log-script";
import { OBSIDIAN_PM, OBSIDIAN_PM_REF, obsidianMoment } from "./vault-code";
import { StandInVault, TEMPLATES, ranTemplate, standInVault } from "./vault-stand-in";

const moment = obsidianMoment();

const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor;
const script = new AsyncFunction("args", "app", "window", LOG_SCRIPT);

/**
 * Open Log Note for the event `title` at `start` (a local time, or a date for an all-day event).
 * The window holds Plainday's classes, unless a case gives its own.
 */
async function openLog(
  v: StandInVault,
  title: string,
  start: string,
  { allDay = false, window = undefined as object | undefined } = {},
) {
  const win = window ?? Object.assign(v.window, { plainday: v.classes });
  return script({ date: start.slice(0, 10), title, start, allDay }, v.app, win);
}

const DAY = "2026-09-15";
const DAILY = `Planner/days/${DAY}.md`;
const AT = `${DAY}T13:30:00`;
const NAME = `${DAY} Kickoff call`;
const ACME = "Projects/Acme/Acme.md";
const PROJECT = "---\ntags:\n  - project\naliases:\n  - Acme Rockets\n---\n";
const LOGS = "Projects/Acme/›logs";
const note = (...lines: string[]) => ["# Tuesday", "", ...lines, "", "## Tasks", "- [ ] Something"].join("\n");
/** A log as Plainday fills it in; `more` is what the Log template added */
const logText = ({ alias = "9/15/26 Kickoff call", parent = "", time = "", endTime = "", more = "" } = {}) =>
  [
    "---",
    `aliases:\n  - ${alias}`,
    "tags:\n  - log",
    parent ? `parent: "${parent}"` : "parent:",
    `date: ${DAY}`,
    time ? `time: ${time}` : "time:",
    endTime ? `endTime: ${endTime}` : "endTime:",
    `who:\n${more}---\n`,
  ].join("\n");

/** The marks each case runs with: Plainday's settings name the one that links a line to its own note */
const MARKS = ["⋯", "📝", "§"];
let mark = MARKS[0];
/** A vault whose Plainday is set to that mark */
const vault = (files: { [path: string]: string }, options = {}) => standInVault(files, { mark, ...options });

const cases: [string, () => Promise<void>][] = [
  [
    "a line with a ⭕: its log is filled in, filed in the project's ›logs, opened, and linked before the line's ID",
    async () => {
      const v = vault({
        [ACME]: PROJECT,
        [DAILY]: note("- [<] 1:30pm\tKickoff call [[Acme|⭕]] ^e-q7m2xk", "\t- 2:00pm"),
      });
      const path = `${LOGS}/${NAME}.md`;
      const r = await openLog(v, "Kickoff call", AT);
      assert.deepEqual(r, { status: "created", name: NAME, path, linked: true, dailyNote: true });
      assert.equal(createdLogMessage(r), `Created ${NAME} in Acme`);
      assert.equal(v.text.get(path), logText({ parent: "[[Acme|Acme Rockets]]", time: "1:30pm", endTime: "2:00pm" }));
      assert.equal(
        v.text.get(DAILY),
        note(`- [<] 1:30pm\tKickoff call [[Acme|⭕]] [[${NAME}|${mark}]] ^e-q7m2xk`, "\t- 2:00pm"),
      );
      assert.deepEqual([v.created, v.opened, v.notices], [[path], [path], []]);
      // Templater's own trigger is held off, so the log isn't filled a second time
      assert.ok(v.pending.has(path));
    },
  ],
  [
    "a line with no ⭕ or 🗃️: its log goes in the Inbox Plainday's settings name",
    async () => {
      for (const inbox of ["Inbox", "Waiting"]) {
        const v = vault({ [DAILY]: note("- [<] 1:30pm\tKickoff call", "\t- 2:00pm") }, { inbox });
        const r = await openLog(v, "Kickoff call", AT);
        assert.equal(r.path, `${inbox}/${NAME}.md`);
        assert.equal(createdLogMessage(r), `Created ${NAME} in ${inbox}`);
        assert.equal(v.text.get(r.path), logText({ time: "1:30pm", endTime: "2:00pm" }));
        assert.equal(v.text.get(DAILY), note(`- [<] 1:30pm\tKickoff call [[${NAME}|${mark}]]`, "\t- 2:00pm"));
      }
    },
  ],
  [
    "the Log template's own properties are added to Plainday's",
    async () => {
      const v = vault({ [DAILY]: note("- [<] 1:30pm\tKickoff call"), [`${TEMPLATES}/Log.md`]: "<% Log %>" });
      v.classes.Settings.get().templates.log = `${TEMPLATES}/Log.md`;
      const r = await openLog(v, "Kickoff call", AT);
      assert.equal(v.text.get(r.path), logText({ time: "1:30pm", more: ranTemplate("Log") }));
    },
  ],
  [
    "with Templater off, a log is made from a template with {{title}}, and leaves out one with Templater code",
    async () => {
      for (const [template, body, notices] of [
        ["# {{title}}\n", `# ${NAME}\n`, 0],
        ["<% Log %>", "", 1],
      ] as const) {
        const files = { [DAILY]: note("- [<] 1:30pm\tKickoff call"), [`${TEMPLATES}/Log.md`]: template };
        const v = vault(files, { templater: false });
        v.classes.Settings.get().templates.log = `${TEMPLATES}/Log.md`;
        const r = await openLog(v, "Kickoff call", AT);
        assert.deepEqual([r.status, v.opened, v.notices.length], ["created", [r.path], notices]);
        assert.equal(v.text.get(r.path), logText({ time: "1:30pm" }) + body);
      }
    },
  ],
  [
    "an event with no line in its daily note gets one with its log, after the day's events and above the tasks",
    async () => {
      const [event, task] = ["- [<] 9:00am\tStandup", "- [ ] Something"];
      const v = vault({ [DAILY]: [event, "\t- 9:20am", task].join("\n") });
      const r = await openLog(v, "Kickoff call", AT);
      assert.deepEqual([r.status, r.path, r.linked], ["created", `Inbox/${NAME}.md`, false]);
      const line = `- [<] Kickoff call [[${NAME}|${mark}]]`;
      assert.equal(v.text.get(DAILY), [event, "\t- 9:20am", line, task].join("\n"));
    },
  ],
  [
    "a line that links its log opens that log, whatever its name, and changes nothing",
    async () => {
      const path = "Projects/Acme/›logs/2026-09-10 Kickoff.md";
      for (const line of [
        `- [<] 1:30pm\tKickoff call [[2026-09-10 Kickoff|${mark}]]`,
        `- [<] 1:30pm\tKickoff call ℹ️ 🆓 [[Acme|⭕]] [[2026-09-10 Kickoff|${mark}]] ^e-q7m2xk`,
        `- [<] 1:30pm\tKickoff call ℹ️ 🆓 [[2026-09-10 Kickoff|${mark}]] [[Acme|⭕]]`,
      ]) {
        const v = vault({ [DAILY]: note(line), [path]: "", [ACME]: PROJECT });
        const r = await openLog(v, "Kickoff call", AT);
        assert.deepEqual([r.status, r.name, r.path], ["opened", "2026-09-10 Kickoff", path]);
        assert.deepEqual([v.opened, v.created, v.text.get(DAILY)], [[path], [], note(line)]);
      }
    },
  ],
  [
    "an event moved to another day opens the log its line took along",
    async () => {
      const v = vault({
        "Planner/days/2026-09-16.md": note(`- [<] 9:00am\tKickoff call [[${NAME}|${mark}]]`),
        [DAILY]: note(),
        [`Inbox/${NAME}.md`]: "",
      });
      const r = await openLog(v, "Kickoff call", "2026-09-16T09:00:00");
      assert.deepEqual([r.status, r.name], ["opened", NAME]);
      assert.deepEqual(v.created, []);
    },
  ],
  [
    "a title whose log name differs (a colon) is linked under that name",
    async () => {
      const v = vault({ [DAILY]: note("- [<] 1:30pm\tKickoff: Q3") });
      const r = await openLog(v, "Kickoff: Q3", AT);
      assert.equal(r.name, "2026-09-15 Kickoff - Q3");
      assert.equal(v.text.get(DAILY), note(`- [<] 1:30pm\tKickoff: Q3 [[2026-09-15 Kickoff - Q3|${mark}]]`));
    },
  ],
  [
    "a log of the event's name made before is linked and opened, not made again",
    async () => {
      const path = `Projects/Acme/›logs/${NAME}.md`;
      const v = vault({ [DAILY]: note("- [<] 1:30pm\tKickoff call [[Acme|⭕]]"), [path]: "", [ACME]: PROJECT });
      const r = await openLog(v, "Kickoff call", AT);
      assert.deepEqual([r.status, r.path], ["opened", path]);
      assert.equal(v.text.get(DAILY), note(`- [<] 1:30pm\tKickoff call [[Acme|⭕]] [[${NAME}|${mark}]]`));
      assert.deepEqual(v.created, []);
    },
  ],
  [
    "opened again, the log it made opens, and nothing is made or changed",
    async () => {
      const v = vault({ [DAILY]: note("- [<] 1:30pm\tKickoff call") });
      await openLog(v, "Kickoff call", AT);
      const once = new Map(v.text);
      const r = await openLog(v, "Kickoff call", AT);
      assert.deepEqual([r.status, r.name, v.created.length], ["opened", NAME, 1]);
      assert.deepEqual(v.text, once);
    },
  ],
  [
    "of two events with one title, the one at the event's time gets the log",
    async () => {
      const v = vault({ [DAILY]: note("- [<] 9:00am\tKickoff call", "- [<] 1:30pm\tKickoff call") });
      const r = await openLog(v, "Kickoff call", AT);
      assert.equal(
        v.text.get(DAILY),
        note("- [<] 9:00am\tKickoff call", `- [<] 1:30pm\tKickoff call [[${NAME}|${mark}]]`),
      );
      assert.equal(v.text.get(r.path), logText({ time: "1:30pm" }));
    },
  ],
  [
    "an all-day event's line is linked the same way, and its log has no times",
    async () => {
      const v = vault({ [DAILY]: note("- [<] all day\tOffsite") });
      const r = await openLog(v, "Offsite", DAY, { allDay: true });
      assert.equal(v.text.get(DAILY), note(`- [<] all day\tOffsite [[2026-09-15 Offsite|${mark}]]`));
      assert.equal(v.text.get(r.path), logText({ alias: "9/15/26 Offsite" }));
    },
  ],
  [
    "a Plainday too old to have openLog gets an error saying to update it, and nothing is opened, made or changed",
    async () => {
      const v = vault({ [DAILY]: note("- [<] 1:30pm\tKickoff call") });
      const before = new Map(v.text);
      for (const EventLog of [undefined, {}]) {
        const r = await openLog(v, "Kickoff call", AT, { window: { moment, plainday: { ...v.classes, EventLog } } });
        assert.match(r.error, /update Plainday/);
      }
      assert.deepEqual([v.text, v.opened, v.created], [before, [], []]);
    },
  ],
  [
    "without Plainday's global, the script says so and opens and makes nothing, whatever CustomJS's holds",
    async () => {
      const v = vault({ [DAILY]: note("- [<] 1:30pm\tKickoff call") });
      const before = new Map(v.text);
      const r = await openLog(v, "Kickoff call", AT, { window: { moment, customJS: v.classes } });
      assert.deepEqual(r, { error: "Plainday isn't loaded in Obsidian" });
      assert.deepEqual([v.text, v.opened, v.created], [before, [], []]);
    },
  ],
  [
    "SYSTEM gives Plainday's classes, and nothing without them, whatever CustomJS's global holds",
    async () => {
      const system = new Function("window", `return ${SYSTEM}`);
      const plainday = { name: "Plainday's" };
      const customJS = { name: "CustomJS's" };
      assert.equal(system({ plainday, customJS }), plainday);
      assert.equal(system({ customJS }), undefined);
    },
  ],
  [
    "the message names the project's or area's folder, else the log's own, and no folder at the top of the vault",
    async () => {
      const message = (path: string) => createdLogMessage({ name: NAME, path });
      assert.equal(message(`Projects/Clients/Acme/›logs/${NAME}.md`), `Created ${NAME} in Acme`);
      assert.equal(message(`Projects/Acme/›Logs/${NAME}.md`), `Created ${NAME} in Acme`);
      assert.equal(message(`Notes/Inbox/${NAME}.md`), `Created ${NAME} in Inbox`);
      assert.equal(message(`${NAME}.md`), `Created ${NAME}`);
    },
  ],
];

(async () => {
  let failed = 0;
  for (const [name, check] of MARKS.flatMap((m) => cases.map(([n, c]) => [`[${m}] ${n}`, [m, c]] as const))) {
    try {
      mark = check[0];
      await check[1]();
      console.log("ok  ", name);
    } catch (e) {
      failed++;
      console.log("FAIL", name, "\n     ", (e as Error).message.split("\n").join("\n      "));
    }
  }
  console.log(`\n(Obsidian PM at ${OBSIDIAN_PM_REF} in ${OBSIDIAN_PM}, Obsidian's moment ${moment.version})`);
  process.exit(failed ? 1 : 0);
})();
