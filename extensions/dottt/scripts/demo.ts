// Preview the widget with fake meetings (development builds only).
//
//   npm run demo                 list scenarios
//   npm run demo -- <scenario>   write it; the widget picks it up within 20s
//   npm run demo -- off          back to your real agenda
//
// Writes ~/Library/Application Support/Dottt/agenda.demo.json, which `ray
// develop` builds read instead of agenda.json for two hours after it's
// written. Store builds never read it. Times are relative to now, so rerun a
// scenario to reset its clock.

import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { type Agenda, type AgendaEvent, DEMO_PATH } from "../src/agenda.ts";

const M = 60;
const now = Math.floor(Date.now() / 1000);

type Provider = "meet" | "zoom" | "teams" | "webex";

const COLORS = ["#039be5", "#7986cb", "#33b679", "#e67c73", "#f6bf26", "#8e24aa", "#f4511e"];

let counter = 0;
function meeting(
  title: string,
  startMin: number,
  lengthMin: number,
  opts: { link?: Provider; declined?: boolean; allDay?: boolean } = {},
): AgendaEvent {
  const id = `demo-${++counter}`;
  const start = now + startMin * M;
  const end = start + lengthMin * M;
  const links: Record<Provider, string> = {
    meet: "https://meet.google.com/abc-defg-hij",
    zoom: "https://us06web.zoom.us/j/1234567890",
    teams: "https://teams.microsoft.com/l/meetup-join/demo",
    webex: "https://example.webex.com/meet/demo",
  };
  return {
    id,
    title,
    start: new Date(start * 1000).toISOString(),
    end: new Date(end * 1000).toISOString(),
    startEpoch: start,
    endEpoch: end,
    allDay: opts.allDay ?? false,
    declined: opts.declined ?? false,
    color: COLORS[counter % COLORS.length],
    calendar: { id: "demo@example.com", name: "Work" },
    location: null,
    join: opts.link
      ? { url: links[opts.link], provider: opts.link, dotttUrl: `dottt://join/${id}`, autoJoin: true }
      : null,
  };
}

/** Minutes from now until local midnight, so "tomorrow" lands tomorrow. */
function minutesToMidnight(): number {
  const d = new Date();
  d.setHours(24, 0, 0, 0);
  return Math.ceil((d.getTime() / 1000 - now) / M);
}

const scenarios: Record<string, { about: string; events: () => AgendaEvent[]; syncedAgoMin?: number }> = {
  full: {
    about: "Back-to-back day: a meeting on now plus 10 more (try ⌘+ / ⌘− for sizes)",
    events: () => [
      meeting("Design Review", -20, 45, { link: "zoom" }),
      meeting("Standup", 25, 15, { link: "meet" }),
      meeting("1:1 with Priya", 45, 30, { link: "meet" }),
      meeting("iOS Interview", 80, 60, { link: "zoom" }),
      meeting("Lunch", 145, 45),
      meeting("Q1 Roadmap", 195, 60, { link: "teams" }),
      meeting("Acme Kickoff", 260, 30, { link: "zoom" }),
      meeting("Sprint Retro", 295, 45, { link: "meet" }),
      meeting("Hiring Sync", 345, 30, { link: "meet" }),
      meeting("Office Hours", 380, 30, { link: "webex" }),
      meeting("Wrap-up", 415, 15),
    ],
  },
  current: {
    about: "A meeting with a link started 10 minutes ago: green Join, Enter joins it",
    events: () => [
      meeting("Sprint Planning", -10, 50, { link: "zoom" }),
      meeting("Lunch with Sam", 70, 60),
      meeting("Product Sync", 150, 30, { link: "meet" }),
    ],
  },
  "current-no-link": {
    about: "In a meeting with no link (in person): no Join, Enter opens Dottt",
    events: () => [meeting("Offsite Workshop", -30, 90), meeting("Design Critique", 75, 45, { link: "meet" })],
  },
  "starting-soon": {
    about: "Next meeting starts in 3 minutes: Join shows early, Enter joins it",
    events: () => [
      meeting("Weekly Team Meeting", 3, 30, { link: "meet" }),
      meeting("Customer Demo", 60, 45, { link: "zoom" }),
      meeting("Code Review Pairing", 150, 60, { link: "teams" }),
    ],
  },
  "up-next": {
    about: "Next meeting in 12 minutes: orange countdown, not joinable yet",
    events: () => [
      meeting("Architecture Review", 12, 60, { link: "zoom" }),
      meeting("Lunch", 90, 60),
      meeting("Investor Update", 180, 30, { link: "meet" }),
    ],
  },
  "back-to-back": {
    about: "Current meeting wraps up as the next one is about to start: both show Join, Enter picks the next one",
    events: () => [
      meeting("Pipeline Review", -50, 60, { link: "zoom" }),
      meeting("Design Interview", 4, 45, { link: "meet" }),
      meeting("Team Lunch", 60, 60),
    ],
  },
  overlap: {
    about: "Two meetings on at once, one without a link: Enter joins the linked one",
    events: () => [
      meeting("Focus Time", -45, 120),
      meeting("Incident Review", -5, 30, { link: "teams" }),
      meeting("Vendor Call", 90, 30, { link: "webex" }),
    ],
  },
  "ending-soon": {
    about: "Last meeting of the day with 4 minutes left",
    events: () => [meeting("All Hands", -56, 60, { link: "zoom" })],
  },
  "skipped-events": {
    about: "Declined and all-day events are hidden; only Standup shows",
    events: () => [
      meeting("Company Holiday Party (all day)", -600, 24 * 60, { allDay: true }),
      meeting("Optional: Brown Bag", 20, 60, { link: "zoom", declined: true }),
      meeting("Standup", 40, 15, { link: "meet" }),
    ],
  },
  done: {
    about: "Nothing left today: empty state with tomorrow's first meeting",
    events: () => [meeting("Morning Standup", minutesToMidnight() + 9 * 60 + 30, 15, { link: "meet" })],
  },
  empty: {
    about: "Nothing today or this week",
    events: () => [],
  },
  stale: {
    about: "Dottt last synced 2 hours ago: warning icon on the first row",
    syncedAgoMin: 120,
    events: () => [meeting("Board Prep", 30, 60, { link: "meet" }), meeting("Dinner", 300, 90)],
  },
  unsupported: {
    about: "agenda.json from a future Dottt with schema 2: asks to update the extension",
    events: () => [],
  },
};

async function main() {
  const name = process.argv[2];

  if (!name) {
    console.log("Usage: npm run demo -- <scenario>   (or `off`)\n");
    const width = Math.max(...Object.keys(scenarios).map((k) => k.length));
    for (const [key, s] of Object.entries(scenarios)) console.log(`  ${key.padEnd(width)}  ${s.about}`);
    return;
  }

  if (name === "off") {
    await rm(DEMO_PATH, { force: true });
    console.log("Demo off: the widget reads your real agenda again (within 20s).");
    return;
  }

  const scenario = scenarios[name];
  if (!scenario) {
    console.error(`Unknown scenario "${name}". Run \`npm run demo\` for the list.`);
    process.exit(1);
  }

  const synced = now - (scenario.syncedAgoMin ?? 1) * M;
  const agenda: Agenda = {
    schema: name === "unsupported" ? 2 : 1,
    app: { version: "demo" },
    generatedAt: new Date(now * 1000).toISOString(),
    syncedAt: new Date(synced * 1000).toISOString(),
    syncedAtEpoch: synced,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    events: scenario.events().sort((a, b) => a.startEpoch - b.startEpoch),
  };

  await mkdir(dirname(DEMO_PATH), { recursive: true });
  await writeFile(DEMO_PATH, JSON.stringify(agenda, null, 2) + "\n", { mode: 0o600 });
  console.log(`Demo "${name}": ${scenario.about}`);
  console.log("Open Raycast; the card updates within 20s (or ⌘K → Reload).");
  console.log("`npm run demo -- off` to go back to your real agenda.");
}

main();
