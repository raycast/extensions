import { applyAccount, DailyRow, getDailyRows } from "./balance";
import { OvertimeAccount, Session, WorkCalendar } from "./types";
import { dayKey, dayKeyFromIso } from "./utils";

export function summarize(rows: DailyRow[]) {
  const total = { net: 0, breaks: 0, targetMs: 0, credit: 0, worked: 0, vacation: 0, sick: 0, holidays: 0, timeOff: 0 };
  for (const row of rows) {
    total.net += row.net;
    total.breaks += row.breaks;
    total.targetMs += row.targetMs;
    total.credit += row.credit;
    if (row.net > 0) total.worked++;
    if (row.leave === "Vacation") total.vacation++;
    if (row.leave === "Sick Day") total.sick++;
    if (row.leave === "Public Holiday") total.holidays++;
    if (row.leave === "Time Off in Lieu") total.timeOff += Math.max(0, -row.credit);
  }
  return total;
}

export function getReport(
  data: { sessions: Session[]; calendar: WorkCalendar; account?: OvertimeAccount; now: Date },
  reference: Date,
  yearly: boolean,
) {
  const { sessions, calendar, account, now } = data;
  const start = new Date(reference.getFullYear(), yearly ? 0 : reference.getMonth(), 1);
  const end = new Date(start.getFullYear(), start.getMonth() + (yearly ? 12 : 1), 0, 23, 59, 59, 999);
  // Do not count unrecorded months before tracking began as missed work.
  const trackingStart = sessions.reduce(
    (first, session) => {
      const key = dayKeyFromIso(session.start);
      return key < first ? key : first;
    },
    account?.start ?? dayKey(now),
  );
  const from = trackingStart > dayKey(start) ? trackingStart : dayKey(start);
  const until = dayKey(end > now ? now : end);
  // Calendar totals span the period. Only the account section depends on the opening date.
  const first = new Date((account && account.start < from ? account.start : from) + "T00:00:00");
  const rows = getDailyRows(sessions, calendar, first, end > now ? now : end, now);
  const days = rows.filter((row) => row.key >= from);
  const months = Array.from(new Set(days.map((day) => day.key.slice(0, 7))), (key) => ({
    key,
    ...summarize(days.filter((day) => day.key.startsWith(key))),
  }));
  const totals = summarize(days);
  if (!account || account.start > until) return { from, until, days, months, totals };
  const ledger = applyAccount(rows, account);
  const opening = ledger.findLast((day) => day.key < from)?.balance ?? account.openingMs;
  const closing = ledger.at(-1)?.balance ?? opening;
  const entries = account.adjustments.filter((entry) => entry.date >= from && entry.date <= until);
  const payouts = entries.reduce((sum, entry) => (entry.kind === "Payout" ? sum + entry.amountMs : sum), 0);
  const corrections = entries.reduce((sum, entry) => (entry.kind === "Correction" ? sum + entry.amountMs : sum), 0);
  return {
    from,
    until,
    days,
    months,
    totals,
    overtime: {
      from: account.start > from ? account.start : from,
      opening,
      closing,
      payouts,
      corrections,
      earned: closing - opening - payouts - corrections,
    },
  };
}

export function reportTable(days: DailyRow[]) {
  const header = "Date\tDay type\tNet (s)\tBreaks (s)\tTarget (s)\tCredited (s)";
  return [
    header,
    ...days.map((row) =>
      [
        row.key,
        row.holiday ?? row.leave ?? (row.isWorkDay ? "Work day" : "Off"),
        ...[row.net, row.breaks, row.targetMs, row.credit].map((ms) => Math.round(ms / 1000)),
      ].join("\t"),
    ),
  ].join("\n");
}
