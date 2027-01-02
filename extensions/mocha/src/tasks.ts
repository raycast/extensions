export type Task = {
  id: string;
  title: string;
  revision: number;
  due_date: string | null;
  is_completed: boolean;
  is_cancelled: boolean;
};
export type Input = { title: string; notes?: string; due_date?: string };
export class Problem extends Error {}

export function draft(title: string, notes = "", due?: Date | null): Input {
  title = title.trim();
  if (!title || title.length > 500 || /\p{Cc}/u.test(title))
    throw new Problem("Enter a single-line title of up to 500 characters.");
  if (notes.length > 100000 || notes.includes("\0"))
    throw new Problem("Shorten the notes or remove unsupported characters.");
  const data = {
    title,
    ...(notes.trim() ? { notes } : {}),
    ...(due ? { due_date: due.toISOString() } : {}),
  };
  if (Buffer.byteLength(JSON.stringify(data)) > 128000)
    throw new Problem("Shorten the notes before saving.");
  return data;
}

export function quick(text: string, now = new Date()): Input {
  const match =
    /^(.+?)\s+(today|tomorrow)(?:\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?)?$/i.exec(
      text.trim(),
    );
  if (!match) return draft(text);
  const [, title, day, hours, minutes, period] = match;
  const due = new Date(now);
  if (day.toLowerCase() === "tomorrow") due.setDate(due.getDate() + 1);
  let hour = Number(hours ?? 9);
  const minute = Number(minutes ?? 0);
  if (minute > 59 || hour > 23 || (period && (hour < 1 || hour > 12)))
    throw new Problem("Use a time like 3pm or 14:30.");
  if (period) hour = (hour % 12) + (period.toLowerCase() === "pm" ? 12 : 0);
  due.setHours(hour, minute, 0, 0);
  if (due.getHours() !== hour || due.getMinutes() !== minute)
    throw new Problem("That time does not exist in your time zone.");
  return draft(title, "", due);
}

export function splitSelection(text: string) {
  const [first, ...rest] = text.replace(/^(?:[ \t]*\r?\n)+/, "").split(/\r?\n/);
  return first.length > 120
    ? { title: "", notes: text }
    : { title: first.trim(), notes: rest.join("\n") };
}

export function todayRange(now: Date) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return {
    from: start.toISOString(),
    to: new Date(end.getTime() - 1).toISOString(),
  };
}

export function completePath(task: Task) {
  if (
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(task.id) ||
    !Number.isSafeInteger(task.revision) ||
    task.revision < 1
  )
    throw new Problem("Refresh the task list.");
  return "/tasks/" + task.id + "/complete";
}
