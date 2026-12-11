import assert from "node:assert/strict";
import { test } from "node:test";

import { readFileSync } from "node:fs";

import {
  formatRrule,
  groupAutomationsByStatus,
  parseAutomation,
  parseAutomationList,
  parseAutomationShow,
} from "../src/automations.ts";

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(`tests/fixtures/${name}.json`, "utf8")).result;
}

/**
 * The machine the fixtures were captured on has no automation, so the
 * populated list follows Orca's own Automation type, as the CLI prints it.
 */
const automations = parseAutomationList(fixture("automations-list"));
const byId = (id: string) => automations.find((item) => item.id === id);

test("an Orca with no automation gives an empty list", () => {
  assert.deepEqual(parseAutomationList(fixture("automations-empty")), []);
});

test("an automation carries its schedule, target, agent and precheck command", () => {
  const daily = byId("auto-daily");

  assert.equal(daily?.scheduleLabel, "Daily at 9:30 AM");
  assert.equal(daily?.targetLabel, "checkout");
  assert.equal(daily?.targetPath, "/Users/you/code/checkout");
  assert.equal(daily?.agentId, "claude");
  assert.equal(daily?.model, "sonnet-5");
  assert.equal(daily?.effort, "high");
  // Orca saves the precheck as { command, timeoutSeconds }.
  assert.equal(daily?.precheck, "git fetch && git diff --quiet origin/main");
  assert.equal(byId("auto-weekdays")?.precheck, null);
});

test("the last run comes from the list's usage summary when the automation has none", () => {
  const daily = byId("auto-daily");
  const bot = byId("auto-bot");
  const weekdays = byId("auto-weekdays");

  assert.equal(daily?.lastRunStatus, "completed");
  assert.equal(daily?.lastRunAt, 1700003600000);
  assert.equal(bot?.lastRunStatus, "failed");
  assert.equal(bot?.lastRunAt, 1700001000000);
  assert.equal(weekdays?.lastRunStatus, null);
  assert.equal(weekdays?.lastRunAt, null);
});

test("an automation that runs as a bot is labelled as one, with no path to show", () => {
  const bot = byId("auto-bot");

  assert.equal(bot?.targetLabel, "Bot");
  assert.equal(bot?.targetPath, null);
});

test("a target with no provider is named after its folder", () => {
  assert.equal(byId("auto-weekdays")?.targetLabel, "api");
});

test("an automation with no rule says why: events, a one-time wait, or nothing", () => {
  assert.equal(byId("auto-events")?.scheduleLabel, "Event-triggered");
  assert.equal(byId("auto-wait")?.scheduleLabel, "One-time");
  assert.equal(parseAutomation({ id: "x" })?.scheduleLabel, "Manual");
});

test("a disabled automation lands in its own section, each section by name", () => {
  const groups = groupAutomationsByStatus(automations);

  assert.deepEqual(
    groups.map((group) => [
      group.title,
      group.automations.map((item) => item.name),
    ]),
    [
      [
        "Enabled",
        [
          "Morning triage",
          "On pull request",
          "Scout digest",
          "Wait for the release",
        ],
      ],
      ["Disabled", ["Standup notes"]],
    ],
  );
  assert.deepEqual(groupAutomationsByStatus([]), []);
});

test("an entry with no id is not an automation", () => {
  assert.equal(parseAutomation({ name: "Nameless" }), null);
  assert.deepEqual(parseAutomationList({ automations: [{ name: "x" }] }), []);
});

test("an automation with no name is called Untitled", () => {
  assert.equal(parseAutomation({ id: "a" })?.name, "Untitled Automation");
});

test("show keeps the last run the list already knew", () => {
  const shown = parseAutomationShow(
    { automation: { id: "auto-daily", name: "Morning triage" } },
    { lastRunStatus: "completed", lastRunAt: 5 },
  );

  assert.equal(shown?.lastRunStatus, "completed");
  assert.equal(shown?.lastRunAt, 5);
  assert.equal(parseAutomationShow({}), null);
});

test("common rules read as words, and an unknown one is shown as it is", () => {
  assert.equal(formatRrule(""), "Manual");
  assert.equal(formatRrule("FREQ=MINUTELY;INTERVAL=15"), "Every 15 minutes");
  assert.equal(formatRrule("FREQ=HOURLY"), "Hourly");
  assert.equal(
    formatRrule("FREQ=HOURLY;INTERVAL=2;BYMINUTE=5"),
    "Every 2 hours at :05",
  );
  assert.equal(
    formatRrule("FREQ=WEEKLY;BYDAY=SA,SU;BYHOUR=10"),
    "Weekends at 10:00 AM",
  );
  assert.equal(
    formatRrule("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO"),
    "Every 2 weeks (Mon)",
  );
  assert.equal(
    formatRrule("FREQ=MONTHLY;BYMONTHDAY=1;BYHOUR=0"),
    "Monthly on day 1 at 12:00 AM",
  );
  assert.equal(formatRrule("FREQ=YEARLY;BYMONTH=1"), "FREQ=YEARLY;BYMONTH=1");
});

test("a rule with a part the words would drop is shown as it is", () => {
  for (const rule of [
    "FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=9",
    "FREQ=DAILY;BYHOUR=9,17",
    "FREQ=WEEKLY;BYDAY=1MO",
    "FREQ=MONTHLY;BYMONTHDAY=1;BYSETPOS=-1",
    "FREQ=HOURLY;BYHOUR=9",
  ]) {
    assert.equal(formatRrule(rule), rule);
  }
  assert.equal(
    formatRrule("FREQ=DAILY;BYHOUR=9;BYMINUTE=30"),
    "Daily at 9:30 AM",
  );
});
