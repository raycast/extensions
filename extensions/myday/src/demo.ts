import type { Call } from "./myday";

// A made-up day and week, used only in development for store screenshots. Not anyone's real data.

const CATS = [
  { id: "work", name: "Work", color: "#4766d1", kind: "exclusive" },
  { id: "play", name: "Play", color: "#e08a2c", kind: "exclusive" },
  { id: "sleep", name: "Sleep", color: "#7a62c2", kind: "exclusive" },
  { id: "move", name: "Move", color: "#179c8f", kind: "overlay" },
  { id: "people", name: "People", color: "#d1528a", kind: "overlay" },
  { id: "other", name: "Other", color: "#9a9ca0", kind: "exclusive" },
  { id: "unsorted", name: "Unsorted", color: "#b7ab97", kind: "exclusive" },
  { id: "untracked", name: "Untracked", color: "#d6d6d3", kind: "exclusive" },
];

// newest last: name, category, project, minutes
const BLOCKS: [string, string, string | null, number][] = [
  ["Sleep", "sleep", null, 440],
  ["Morning run", "move", null, 35],
  ["Thesis chapter 3", "work", "Thesis", 80],
  ["Inbox and messages", "unsorted", null, 9],
  ["Design review call", "work", "Northwind", 30],
  ["Watching a cooking video", "play", null, 14],
  ["Lunch with Sam", "people", null, 55],
  ["Landing page layout", "work", "Studio site", 95],
  ["Reading the news", "play", null, 21],
  ["Writing the onboarding copy", "work", "Studio site", 42],
];

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function day() {
  let t = Date.now() - BLOCKS.reduce((s, b) => s + b[3], 0) * 60_000;
  const cards = BLOCKS.map(([name, category, project, minutes]) => {
    const start = t;
    t += minutes * 60_000;
    return { kind: "session", name, category, project, start, end: t, minutes };
  });
  return {
    date: ymd(new Date()),
    totals: [
      { category: "work", minutes: 247, overlay: false },
      { category: "sleep", minutes: 440, overlay: false },
      { category: "play", minutes: 95, overlay: false },
      { category: "unsorted", minutes: 12, overlay: false },
      { category: "untracked", minutes: 20, overlay: false },
      { category: "people", minutes: 50, overlay: true },
      { category: "move", minutes: 35, overlay: true },
    ],
    projects: [
      { project: "Studio site", time: "2h 17m" },
      { project: "Thesis", time: "1h 20m" },
      { project: "Northwind", time: "0h 30m" },
      { project: "No project", time: "0h 12m" },
    ],
    cards,
    unsure_blocks: 3,
  };
}

const WORK = [312, 366, 264, 408, 342, 72, 0];
const LAST_WORK = [290, 330, 350, 310, 280, 40, 0];

function week(date: string, past: boolean) {
  const [y, m, d] = date.split("-").map(Number);
  const at = new Date(y, m - 1, d, 12);
  const monday = new Date(at.getFullYear(), at.getMonth(), at.getDate() - ((at.getDay() + 6) % 7), 12);
  const todayIdx = (new Date().getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => {
    const dd = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i, 12);
    if (!past && i > todayIdx) return { date: ymd(dd), totals: [] };
    const w = (past ? LAST_WORK : WORK)[i];
    return {
      date: ymd(dd),
      totals: [
        { category: "work", minutes: w },
        { category: "sleep", minutes: 420 + ((i * 37) % 60) },
        { category: "play", minutes: 90 + ((i * 53) % 80) },
        { category: "people", minutes: 40 + ((i * 29) % 70) },
        { category: "move", minutes: i % 2 ? 0 : 35 },
      ],
    };
  });
}

export function demoCalls(calls: Call[]): unknown[] {
  return calls.map((c) => {
    if (c.name === "get_categories") return CATS;
    if (c.name === "get_week") {
      const date = String(c.arguments?.date ?? ymd(new Date()));
      const [y, m, d] = date.split("-").map(Number);
      // this widget asks for this week and the same day a week ago
      const past = Date.now() - new Date(y, m - 1, d, 12).getTime() > 6 * 86_400_000;
      return week(date, past);
    }
    return day();
  });
}
