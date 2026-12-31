import { executeSQL } from "@raycast/utils";
import { databasePath } from "./paths";

export interface Session {
  started_at: string;
  ended_at: string | null;
}

export interface Stats {
  total: number;
  streak: number;
  bestStreak: number;
  sessions: number;
  longest: number;
  daily: { date: Date; seconds: number; sessions: number }[];
}

const startOfDay = (time: Date | number, add = 0) => {
  const day = new Date(time);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + add);
};

export function countStats(sessions: Session[], days: number, now = new Date()): Stats {
  const first = startOfDay(now, 1 - days).getTime();
  const perDay = new Map<number, { seconds: number; sessions: number }>();
  const played = new Set<number>();
  const lengths: number[] = [];
  let total = 0;
  for (const { started_at, ended_at } of sessions) {
    const start = Date.parse(started_at);
    const end = Date.parse(ended_at ?? "");
    if (!(end >= start)) continue;
    played.add(startOfDay(start).getTime());
    const length = Math.floor((end - start) / 1000);
    if (!length) continue;
    total += length;
    const inside = Math.floor((end - Math.max(start, first)) / 1000);
    if (inside > 0) lengths.push(inside);
    for (let from = start; from < end;) {
      const day = startOfDay(from).getTime();
      const until = Math.min(end, startOfDay(from, 1).getTime());
      const { seconds, sessions } = perDay.get(day) ?? { seconds: 0, sessions: 0 };
      perDay.set(day, { seconds: seconds + Math.floor((until - from) / 1000), sessions: sessions + 1 });
      played.add(day);
      from = until;
    }
  }

  let bestStreak = 0;
  let run = 0;
  let previous: number | undefined;
  for (const day of [...played].sort((a, b) => a - b)) {
    run = previous !== undefined && startOfDay(previous, 1).getTime() === day ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
    previous = day;
  }
  const recent = previous !== undefined && previous >= startOfDay(now, -1).getTime();

  return {
    total,
    streak: recent ? run : 0,
    bestStreak,
    sessions: lengths.length,
    longest: Math.max(0, ...lengths),
    daily: Array.from({ length: days }, (_, i) => {
      const date = startOfDay(now, i + 1 - days);
      return { date, ...(perDay.get(date.getTime()) ?? { seconds: 0, sessions: 0 }) };
    }),
  };
}

export const getSessions = ({ id }: { id: number }) =>
  executeSQL<Session>(databasePath(), `SELECT started_at, ended_at FROM game_sessions WHERE cluster_id = ${id}`);

export function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

export const escape = (text: string) =>
  text
    .replace(/[\p{Cc}\uFFFE\uFFFF]/gu, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;");

interface Dashboard {
  name: string;
  stats: Stats;
  selected: number;
  counts: string[];
  dark: boolean;
}

export function drawDashboard({ name, stats, selected, counts, dark }: Dashboard) {
  const [ink, muted, card, line, bright] = dark
    ? ["#E8E9FF", "#8B8D98", "#FFFFFF0D", "#FFFFFF1F", "#7D92FF"]
    : ["#15171C", "#60646C", "#0000000A", "#0000001F", "#1A2FA8"];
  const blue = "#3150F5";
  const text = (
    x: number,
    y: number,
    value: string,
    { size = 12, color = muted, bold = false, anchor = "start" } = {},
  ) =>
    `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" text-anchor="${anchor}"${bold ? ' font-weight="700"' : ""}>${escape(value)}</text>`;
  const box = (x: number, y: number, width: number, height: number, main = false) =>
    `<rect x="${x + 0.5}" y="${y + 0.5}" width="${width - 1}" height="${height - 1}" rx="10" fill="${main ? `${blue}2E` : card}" stroke="${main ? blue : line}"/>`;
  const { daily, sessions } = stats;
  const range = daily.length;
  const playtime = daily.reduce((sum, d) => sum + d.seconds, 0);

  const cards = [
    ["Playtime", duration(playtime)],
    ["Sessions", String(sessions)],
    ["Avg / session", duration(sessions ? playtime / sessions : 0)],
    ["Longest session", duration(stats.longest)],
    ["Days played", `${daily.filter((d) => d.seconds).length} of ${range}`],
  ].map(([title, value], i) => {
    const x = i * 141;
    return (
      box(x, 34, 132, 66, !i) + text(x + 12, 57, title) + text(x + 12, 84, value, { size: 20, color: ink, bold: true })
    );
  });

  const most = Math.max(...daily.map((d) => d.seconds));
  const step = 668 / range;
  const width = step - Math.min(6, step * 0.2);
  const every = Math.ceil(48 / step);
  const bars = daily.map(({ date, seconds }, i) => {
    const x = 14 + i * step;
    const height = seconds ? Math.max(3, (seconds / most) * 138) : 2;
    const on = i === selected;
    const labelled = on || ((range - 1 - i) % every === 0 && Math.abs(i - selected) >= every);
    const day = date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return [
      on && `<rect x="${x}" y="144" width="${width}" height="146" rx="4" fill="${line}"/>`,
      `<rect x="${x}" y="${290 - height}" width="${width}" height="${height}" rx="3" fill="${seconds ? (on ? bright : blue) : line}"/>`,
      labelled &&
        text(Math.min(664, Math.max(32, x + width / 2)), 308, day, {
          size: 11,
          color: on ? ink : muted,
          anchor: "middle",
        }),
    ];
  });

  const day = daily[selected];
  const heading = day.date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const end = { anchor: "end" };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="696" height="350" viewBox="0 0 696 350" font-family="Inter, -apple-system, 'Segoe UI', sans-serif">
    ${text(0, 18, name.length > 34 ? `${name.slice(0, 33)}…` : name, { size: 18, color: ink, bold: true })}
    ${text(696, 18, `Last ${range} days`, { ...end, size: 13, color: ink, bold: true })}
    ${text(590, 18, "← → day  ·  ↑ ↓ range  ·  ⇥ instance", { ...end, size: 11 })}
    ${cards.join("")}
    ${box(0, 110, 696, 210)}
    ${text(14, 133, heading, { size: 13, color: ink, bold: true })}
    ${text(682, 133, day.seconds ? `${duration(day.seconds)} in ${day.sessions} ${day.sessions === 1 ? "session" : "sessions"}` : "Not played", { ...end, color: ink })}
    ${bars.flat().filter(Boolean).join("")}
    ${text(0, 342, counts.join("  ·  "))}
    ${text(696, 342, `${duration(stats.total)} in total  ·  ${stats.streak} day streak  ·  best ${stats.bestStreak}`, end)}
  </svg>`;
}
