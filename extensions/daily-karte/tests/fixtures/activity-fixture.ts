import { buildViews, MINUTE, type ChartRecord } from "../../src/lib/activity-views";

const fixtureDay = "2026-02-13";
const cards = {
  focus: { name: "Focus", icon: "book", color: "blue" },
  move: { name: "Move", icon: "leaf", color: "sage" },
  meet: { name: "Meet", icon: "users", color: "lavender" },
  meals: { name: "Meals", icon: "utensils", color: "amber" },
} as const;
type Kind = keyof typeof cards;
function time(day: string, hour: number, minute = 0) {
  return new Date(day + "T" + String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0") + ":00").getTime();
}
const at = (n: number) => time(fixtureDay, Math.floor(n / 100), n % 100);
const entries: ChartRecord[] = [];
function add(kind: Kind, start: number | null, end: number) {
  entries.push({ id: "fixture-" + entries.length, cardId: kind, ...cards[kind], start, end });
}
const plan: readonly [Kind, number, number][] = [
  ["focus", 815, 945],
  ["move", 945, 1000],
  ["meet", 1000, 1045],
  ["focus", 1100, 1210],
  ["meals", 1215, 1255],
  ["move", 1300, 1330],
  ["focus", 1345, 1500],
  ["meet", 1600, 1640],
  ["focus", 1645, 1730],
  ["move", 1745, 1830],
  ["meals", 1840, 1915],
  ["focus", 1915, 1955],
];
for (const [kind, start, end] of plan) add(kind, at(start), at(end));
// The preceding sample days intentionally include an empty date and one
// real-time point with no duration, to exercise both labels on the week.
for (const [day, minutes] of [
  ["2026-02-09", { focus: 70, move: 135, meet: 0, meals: 95 }],
  ["2026-02-11", { focus: 285, move: 55, meet: 115, meals: 75 }],
  ["2026-02-12", { focus: 200, move: 100, meet: 35, meals: 90 }],
] as const) {
  let start = time(day, 8);
  for (const [kind, m] of Object.entries(minutes) as [Kind, number][]) {
    if (m > 0) {
      add(kind, start, start + m * MINUTE);
      start += (m + 7) * MINUTE;
    }
  }
}
add("meet", null, time("2026-02-12", 17));
export const fixtureActivity = buildViews(entries, at(2000));
