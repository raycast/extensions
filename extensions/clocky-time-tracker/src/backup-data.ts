import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { regions } from "./calendar";
import { getAccount, getSessions, readRawRecords, withDataLock } from "./storage";
import type { WorkCalendar } from "./types";
import { closeSessionAt, dayKey, sessionEnd } from "./utils";

const date = z.iso.date();
const time = z.iso.datetime({ offset: true });
const id = z.string().min(1);
const interval = z.strictObject({ start: time, end: time, automatic: z.literal(true).optional() });
const session = interval.extend({ id, pauses: z.array(interval).optional() });
const schedule = z.strictObject({ targetHours: z.number().positive(), workDaysPerWeek: z.int().min(1).max(7) });
const plan = z.strictObject({
  from: date,
  region: z.enum(Object.keys(regions) as (keyof typeof regions)[]),
  minutes: z.array(z.int().min(0).max(1440)).length(7).optional(),
});
const calendar = z.strictObject({
  schedule,
  previous: z.array(schedule.extend({ until: date })),
  plans: z.array(plan),
  leave: z.record(date, z.enum(["Vacation", "Public Holiday", "Sick Day", "Time Off in Lieu", "Regular Workday"])),
});
// Match the six-digit hour limit and minute precision of the balance form.
const maxDuration = (999_999 * 60 + 59) * 60_000;
const duration = z.int().multipleOf(60_000).min(-maxDuration).max(maxDuration);
const adjustment = z.strictObject({
  id,
  date,
  kind: z.enum(["Payout", "Correction"]),
  amountMs: duration,
  note: z.string(),
});
const backup = z.strictObject({
  format: z.literal("clocky"),
  version: z.literal(1),
  createdAt: time,
  sessions: z.array(session),
  calendar,
  account: z.strictObject({ start: date, openingMs: duration, adjustments: z.array(adjustment) }).nullable(),
});

type Backup = z.infer<typeof backup>;

function validateIntervals(items: z.infer<typeof interval>[], min: number, max: number) {
  let previous = min;
  for (const item of items.toSorted((a, b) => Date.parse(a.start) - Date.parse(b.start))) {
    const start = Date.parse(item.start);
    const end = Date.parse(item.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < previous || start > end || end > max) {
      throw new Error("Overlapping or invalid session or break.");
    }
    previous = end;
  }
}

function increasing(keys: string[]) {
  return keys.every((key, index) => index === 0 || keys[index - 1] < key);
}

export function validateBackup(input: unknown): Backup {
  const parsed = backup.safeParse(input);
  if (!parsed.success) throw new Error("Invalid or unsupported Clocky backup.");
  const data = parsed.data;
  const { sessions, calendar, account } = data;
  const created = Date.parse(data.createdAt);
  if (!Number.isFinite(created) || created > Date.now()) throw new Error("Backup date is in the future.");
  if (new Set(sessions.map((s) => s.id)).size !== sessions.length) throw new Error("Duplicate session IDs.");
  validateIntervals(sessions, -Infinity, created);
  for (const s of sessions) validateIntervals(s.pauses ?? [], Date.parse(s.start), Date.parse(s.end));
  if (!increasing(calendar.previous.map((p) => p.until)) || !increasing(calendar.plans.map((p) => p.from))) {
    throw new Error("Invalid schedule history.");
  }
  if (account) {
    const today = dayKey();
    if (
      account.start > today ||
      new Set(account.adjustments.map((a) => a.id)).size !== account.adjustments.length ||
      account.adjustments.some(
        (a) => a.date < account.start || a.date > today || a.amountMs === 0 || (a.kind === "Payout" && a.amountMs > 0),
      )
    ) {
      throw new Error("Invalid overtime account or adjustment.");
    }
  }
  return data;
}

class ActiveSessionError extends Error {}

export function snapshot() {
  return withDataLock(({ loadCalendar }) => readSnapshot(loadCalendar, false));
}

async function readSnapshot(loadCalendar: () => Promise<WorkCalendar>, forRestore: boolean) {
  const sessions = await getSessions();
  if (forRestore && sessions.some((session) => session?.start && !session.end)) {
    throw new ActiveSessionError("Clock out before restoring a backup.");
  }
  const calendar = await loadCalendar();
  const account = await getAccount();
  const createdAt = new Date().toISOString();
  for (const session of sessions) {
    if (session.end) continue;
    closeSessionAt(session, sessionEnd(session, createdAt));
  }
  return validateBackup({ format: "clocky", version: 1, createdAt, sessions, calendar, account: account ?? null });
}

export async function writeBackup(directory: string, data: Backup) {
  const file = join(directory, `Clocky-${data.createdAt.replace(/:/g, "-")}.json`);
  await writeFile(file, JSON.stringify(data, null, 2), { flag: "wx", mode: 0o600 });
  return file;
}

export async function readBackup(file: string) {
  const raw = await readFile(file, "utf8");
  try {
    return validateBackup(JSON.parse(raw));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error("This file is not valid JSON.");
    throw error;
  }
}

export async function restoreBackup(data: Backup, safetyDirectory: string) {
  const validated = validateBackup(data);
  return withDataLock(async ({ loadCalendar, replaceData }) => {
    let local: Backup | { raw: Record<string, unknown> };
    try {
      local = await readSnapshot(loadCalendar, true);
    } catch (error) {
      if (error instanceof ActiveSessionError) throw error;
      local = { raw: await readRawRecords() };
    }
    const kind = "raw" in local ? "damaged" : "recovery";
    const safetyFile = join(safetyDirectory, `Clocky-${kind}-${dayKey()}-${randomUUID()}.json`);
    await writeFile(safetyFile, JSON.stringify(local, null, 2), { flag: "wx", mode: 0o600 });
    await replaceData(validated);
    return safetyFile;
  });
}
