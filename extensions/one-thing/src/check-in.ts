// Day logic for the optional daily check-in. No Raycast imports, so it can be tested with plain Node.

export type Outcome = "done" | "some" | "not";
export type Day = { thing: string; outcome?: Outcome; auto?: boolean; prev?: Outcome };
export type History = { days: Record<string, Day> };

export const DAY_STARTS_AT = 4; // 1 a.m. still belongs to yesterday
export const CORRECTION_WINDOW = 2; // days during which an unanswered day can still be corrected

export const CLOSED_MESSAGE: Record<Outcome, string> = {
  done: "Done. That counts.",
  some: "Some counts too.",
  not: "Not today. That's okay.",
};

const pad = (n: number) => String(n).padStart(2, "0");
const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Wall-clock hours, not elapsed time, so the day still turns at 4 on the night the clocks change.
export function dayKey(date: Date): string {
  const d = new Date(date);
  if (d.getHours() < DAY_STARTS_AT) d.setDate(d.getDate() - 1);
  return fmt(d);
}

export function daysBetween(a: string, b: string): number {
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 864e5);
}

// A day left open closes itself. If it had been answered and then reopened, the earlier answer comes back.
export function autoClose(history: History, today: string): History {
  const days = { ...history.days };
  for (const [k, v] of Object.entries(days)) {
    if (k >= today || !v.thing || v.outcome) continue;
    const closed: Day = v.prev ? { ...v, outcome: v.prev } : { ...v, outcome: "not", auto: true };
    delete closed.prev;
    days[k] = closed;
  }
  return { days };
}

// Keeps today's record in step with the thing in the menu bar, however it was set
// (form, argument, Shortcuts launch context or AI tool).
export function syncThing(history: History, today: string, thing: string | undefined): History {
  const d = history.days[today];
  const t = thing?.trim();
  if (t) {
    if (d?.thing === t) return history;
    return setThing(history, today, t);
  }
  if (d && !d.outcome) return clearToday(history, today);
  return history;
}

// A new thing on a day that was already answered keeps that answer, so the count does not drop.
export function setThing(history: History, today: string, text: string): History {
  const t = text.trim();
  if (!t) return history;
  const d = history.days[today];
  const prev = d?.outcome ?? d?.prev;
  const next: Day = prev ? { thing: t, prev } : { thing: t };
  return { days: { ...history.days, [today]: next } };
}

export function clearToday(history: History, today: string): History {
  const days = { ...history.days };
  const d = days[today];
  if (d?.prev) days[today] = { thing: "", prev: d.prev };
  else delete days[today];
  return { days };
}

export function answer(history: History, key: string, outcome: Outcome): History {
  const d = history.days[key];
  if (!d?.thing) return history;
  return { days: { ...history.days, [key]: { thing: d.thing, outcome } } };
}

export function reopen(history: History, today: string): History {
  const d = history.days[today];
  if (!d?.outcome) return history;
  return { days: { ...history.days, [today]: { thing: d.thing, prev: d.outcome } } };
}

// Counts days answered "done" or "some". A reopened day keeps counting, so the number never goes down.
export function showedUp(history: History): number {
  return Object.values(history.days).filter((v) => {
    const o = v.outcome ?? v.prev;
    return o === "done" || o === "some";
  }).length;
}

// The most recent earlier day that closed itself without an answer, if it is recent enough to correct.
export function correctionDay(history: History, today: string): string | null {
  const last = Object.keys(history.days)
    .filter((k) => k < today && history.days[k].thing)
    .sort()
    .pop();
  if (!last) return null;
  const d = history.days[last];
  return d.outcome === "not" && d.auto && daysBetween(last, today) <= CORRECTION_WINDOW ? last : null;
}

// "Make It Smaller" is a ladder: minutes are halved down to 2, then two fixed steps. The last step stays put.
const SPEND = "Spend 2 minutes on: ";
const OPEN = "Open it, nothing else: ";

export function smaller(text: string): string {
  if (text.startsWith(OPEN)) return text;
  if (text.startsWith(SPEND)) return OPEN + text.slice(SPEND.length);
  // A range like "10-15 minutes" is left alone: halving only one end would be wrong.
  const m = text.match(/(?<![\d-])(\d+)\s*(min|mins|minutes|minute)\b(?!\s*-)/i);
  if (m && Number(m[1]) > 2) return text.replace(m[0], `${Math.max(2, Math.floor(Number(m[1]) / 2))} minutes`);
  if (m) return OPEN + text;
  return SPEND + text;
}

export function atFloor(text: string): boolean {
  return smaller(text) === text;
}

// Drops anything that does not look like a day, so a damaged stored value cannot crash the menu bar.
export function parseHistory(raw: string): History | null {
  const OUTCOMES: Outcome[] = ["done", "some", "not"];
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.days !== "object" || parsed.days === null) return null;
    const days: Record<string, Day> = {};
    for (const [k, v] of Object.entries<Record<string, unknown>>(parsed.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== "object" || typeof v.thing !== "string") continue;
      const day: Day = { thing: v.thing };
      if (OUTCOMES.includes(v.outcome as Outcome)) day.outcome = v.outcome as Outcome;
      if (OUTCOMES.includes(v.prev as Outcome)) day.prev = v.prev as Outcome;
      if (v.auto === true) day.auto = true;
      days[k] = day;
    }
    return { days };
  } catch {
    return null;
  }
}
