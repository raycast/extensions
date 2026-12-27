import { Category, Day, WeekDay, ymd } from "./myday";

// A made-up day for a Mac without MyDay, so the card shows what it's for. Every item says "Sample",
// because a narrow card shows one item at a time. useMyDay decides when it shows.

/** Marks an item's title. First, because Raycast cuts titles short from the end. */
export const sampleTitle = (title: string) => `Sample · ${title}`;

export const SAMPLE_TOOLTIP = "A sample day. Get MyDay to see yours.";

// the app's own names and colors
const CATEGORIES: Category[] = [
  { id: "work", name: "Work", color: "#2e90fa", kind: "exclusive" },
  { id: "play", name: "Play", color: "#fe9a00", kind: "exclusive" },
  { id: "sleep", name: "Sleep", color: "#7c86ff", kind: "exclusive" },
  { id: "move", name: "Move", color: "#00bc7d", kind: "overlay" },
  { id: "people", name: "People", color: "#ff6467", kind: "overlay" },
  { id: "unsorted", name: "Unsorted", color: "#525252", kind: "exclusive" },
];

// Names are short so they fit beside "Sample" on a narrow row.
// start time, minutes, name, category, project
const SESSIONS: [string, number, string, string, string | null][] = [
  ["07:40", 42, "Walk", "move", null],
  ["08:45", 30, "Newsletter", "work", "Newsletter"],
  ["09:20", 95, "Homepage", "work", "Studio site"],
  ["11:00", 21, "News", "play", null],
  ["11:25", 80, "Thesis", "work", "Thesis"],
  ["12:50", 55, "Lunch", "people", null],
  ["13:50", 14, "Recipes", "play", null],
  ["14:10", 40, "Chess", "play", null],
  ["15:00", 42, "Feedback", "work", "Studio site"],
];

export function sampleDay(): { day: Day; cats: Category[] } {
  const now = new Date();
  const at = (time: string) => {
    const [h, m] = time.split(":").map(Number);
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).getTime();
  };
  return {
    cats: CATEGORIES,
    day: {
      date: ymd(now),
      // midnight to 15:42, matching the sessions
      totals: [
        { category: "sleep", minutes: 440 },
        { category: "work", minutes: 247 },
        { category: "play", minutes: 75 },
        { category: "unsorted", minutes: 18 },
        { category: "untracked", minutes: 162 },
        { category: "people", minutes: 55, overlay: true },
        { category: "move", minutes: 42, overlay: true },
      ],
      projects: [
        { project: "Studio site", time: "2h 17m" },
        { project: "Thesis", time: "1h 20m" },
        { project: "Newsletter", time: "30m" },
      ],
      cards: SESSIONS.map(([time, minutes, name, category, project]) => ({
        kind: "session",
        name,
        category,
        project,
        start: at(time),
        end: at(time) + minutes * 60_000,
        minutes,
      })),
      unsure_blocks: 0,
    },
  };
}

// minutes per day, oldest first
const WEEK: Record<string, number[]> = {
  work: [310, 385, 270, 420, 345, 95, 247],
  play: [95, 60, 130, 50, 85, 240, 75],
  move: [35, 20, 60, 25, 45, 90, 42],
  people: [40, 75, 30, 55, 90, 180, 55],
  sleep: [430, 405, 455, 390, 420, 510, 440],
};

/** Seven days ending today, so the chart is full whatever day of the week it is. */
export function sampleWeek(): { week: WeekDay[]; last: WeekDay[]; cats: Category[] } {
  const now = new Date();
  const week = Array.from({ length: 7 }, (_, i) => ({
    date: ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i, 12)),
    totals: Object.entries(WEEK).map(([category, minutes]) => ({ category, minutes: minutes[i] })),
  }));
  return { week, last: [], cats: CATEGORIES };
}
