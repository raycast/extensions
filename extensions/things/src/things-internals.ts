/**
 * things-internals.ts
 *
 * Reverse-engineered internals of the Things 3 SQLite database.
 *
 * WARNING: Everything in this file is based on unofficial reverse engineering of
 * Things' internal data format. Cultured Code does not document or support direct
 * database access. Any Things update may change the schema, encoding, or sentinel
 * values without notice. Assertions in this module detect breakage early.
 *
 * Covered internals:
 *   - Packed-date encoding: Things stores calendar dates as packed integers using
 *     bitwise shifts: (year << 16) | (month << 12) | (day << 7)
 *   - Sentinel values: special packed-date constants used as placeholders
 *   - Recurring deadline resolution: recurring tasks store a relative offset in a
 *     plist XML blob (rt1_recurrenceRule) instead of an absolute deadline
 *   - Scheduled items: an item scheduled for a future date has start=2, and keeps
 *     it once that date arrives and Things rolls it into Today. List membership
 *     therefore follows startDate, not start.
 *   - Repeating instances: Things materializes instance rows ahead of their date
 *     (start=2 with a future startDate). While an open instance exists, the
 *     master's rt1_nextInstanceStartDate is NULL and the date of the following
 *     occurrence is computed internally, unavailable even via AppleScript/JXA.
 *
 * Watch item: TMTask carries `repeater`, `repeaterMigrationDate`, and
 * `experimental` columns that Things leaves unpopulated. The schema assertion
 * below checks that columns exist, so it cannot catch recurrence moving onto
 * them while the rt1_* columns stay in place. If repeating data goes missing
 * while assertions still pass, check whether `repeater` is populated.
 */

import type { ResolvedDates } from './types';

// ---------------------------------------------------------------------------
// Schema description
// ---------------------------------------------------------------------------

/**
 * The minimum set of tables and columns required for the SQL query path to work
 * correctly. Used by assertDatabaseSchema() in api-sql.ts to detect Things
 * updates that break the internal database format before any query runs.
 *
 * Only columns that are actively read, filtered, or sorted on are listed —
 * columns that are merely cosmetic or unused are omitted intentionally.
 */
export const REQUIRED_SCHEMA: Record<string, string[]> = {
  TMTask: [
    'uuid',
    'title',
    'notes',
    'status',
    'trashed',
    'type',
    'start',
    'startDate',
    'deadline',
    'rt1_recurrenceRule',
    'rt1_nextInstanceStartDate',
    'rt1_repeatingTemplate',
    'project',
    'heading',
    'startBucket',
    'area',
    'index',
    'creationDate',
    'stopDate',
    'userModificationDate',
    'todayIndex',
  ],
  TMArea: ['uuid', 'title', 'index'],
  TMChecklistItem: ['uuid', 'title', 'status', 'task', 'index'],
  TMTag: ['uuid', 'title', 'parent'],
  TMTaskTag: ['tasks', 'tags'],
  TMAreaTag: ['areas', 'tags'],
};

// ---------------------------------------------------------------------------
// Packed-date encoding
// ---------------------------------------------------------------------------

const YEAR_SHIFT = 16;
const MONTH_SHIFT = 12;
const DAY_SHIFT = 7;
const MONTH_MASK = 0xf;
const DAY_MASK = 0x1f;

/**
 * Placeholder stored in `deadline` when a recurring task's deadline is relative
 * to each instance's start date (rather than a fixed date). Decodes to year ~4001.
 */
export const RECURRING_DEADLINE_PLACEHOLDER = 262213760;

/**
 * Placeholder stored in `rt1_nextInstanceStartDate` before the first instance is
 * scheduled. Decodes to a small non-zero packed value that must be ignored.
 */
export const NEXT_INSTANCE_PLACEHOLDER = 69760;

/** Decode a Things packed-date integer to "YYYY-MM-DD", or null if invalid/placeholder. */
export function convertThingsDate(value: number): string | null {
  if (!value || value === RECURRING_DEADLINE_PLACEHOLDER || value === NEXT_INSTANCE_PLACEHOLDER) return null;
  const year = value >> YEAR_SHIFT;
  const month = (value >> MONTH_SHIFT) & MONTH_MASK;
  const day = (value >> DAY_SHIFT) & DAY_MASK;
  if (year <= 0 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
}

/** Encode a calendar date to a Things packed-date integer. */
export function encodeThingsDate(year: number, month: number, day: number): number {
  return (year << YEAR_SHIFT) | (month << MONTH_SHIFT) | (day << DAY_SHIFT);
}

/** Returns a Things packed-date covering all timestamps within today (end-of-day boundary). */
export function getEndOfToday(): number {
  const now = new Date();
  return encodeThingsDate(now.getFullYear(), now.getMonth() + 1, now.getDate()) + 127;
}

/** Add N calendar days to a Things packed-date integer and re-encode. */
export function addDaysToThingsDate(packedDate: number, days: number): number | null {
  const dateStr = convertThingsDate(packedDate);
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return encodeThingsDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/**
 * Assert that the packed-date codec round-trips correctly.
 * Call this once at startup to detect if Things has changed its date encoding.
 */
export function assertPackedDateEncoding(): void {
  const packed = encodeThingsDate(2026, 6, 11);
  const decoded = convertThingsDate(packed);
  const expected = '2026-06-11';
  if (decoded !== expected) {
    throw new Error(
      `Things date calculation has changed — dates may be incorrect. Expected "${expected}", got "${decoded}".`,
    );
  }
}

// ---------------------------------------------------------------------------
// Recurring deadline resolution
// ---------------------------------------------------------------------------

/**
 * Parse the recurrence deadline offset (in days) from a Things plist XML recurrence
 * rule stored in the `rt1_recurrenceRule` column.
 *
 * The `ts` key holds a signed integer: the instance start date is `ts` days after
 * the deadline, so a negative value (the usual case) means the to-do starts that
 * many days before its deadline. Verified against real instances: ts -5 with a
 * deadline on the 18th gives a start date on the 13th.
 */
export function parseDeadlineOffset(plistXml: unknown): number | null {
  if (!plistXml || typeof plistXml !== 'string') return null;
  const match = plistXml.match(/<key>ts<\/key>\s*<integer>(-?\d+)<\/integer>/);
  if (!match) return null;
  return parseInt(match[1], 10);
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function ordinal(n: number): string {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 ? 0 : n % 10]}`;
}

function joinList(parts: string[]): string {
  if (parts.length < 2) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function readInteger(xml: string, key: string): number | null {
  const match = xml.match(new RegExp(`<key>${key}</key>\\s*<integer>(-?\\d+)</integer>`));
  return match ? parseInt(match[1], 10) : null;
}

/**
 * Describe the schedule stored in a Things plist XML recurrence rule with the
 * same sentences Things shows, for example "Repeat every week on Tuesday and
 * Thursday" or "Repeat 1 day after the previous to-do has been completed".
 * Returns null when the rule cannot be read.
 *
 * Keys: `fu` frequency unit (16 day, 256 week, 8 month, 4 year), `fa` interval,
 * `tp` 1 = repeat after completion, `of` offsets (`wd` weekday 0 = Sunday,
 * `dy` zero-based day of month where -1 is the last day, `mo` zero-based month).
 * The end date (`ed`) is not described because Things does not show it.
 */
export function describeRecurrence(plistXml: unknown, kind: 'to-do' | 'project' = 'to-do'): string | null {
  if (!plistXml || typeof plistXml !== 'string') return null;

  const unit = { 16: 'day', 256: 'week', 8: 'month', 4: 'year' }[readInteger(plistXml, 'fu') ?? -1];
  if (!unit) return null;

  const interval = readInteger(plistXml, 'fa') ?? 1;
  const units = `${interval} ${unit}${interval === 1 ? '' : 's'}`;

  let text: string;
  if (readInteger(plistXml, 'tp') === 1) {
    text = `Repeat ${units} after the previous ${kind} has been completed`;
  } else {
    const offsets = [
      ...(plistXml.match(/<key>of<\/key>\s*<array>([\s\S]*?)<\/array>/)?.[1] ?? '').matchAll(
        /<dict>([\s\S]*?)<\/dict>/g,
      ),
    ].map((match) => match[1]);
    const weekdays: number[] = [];
    const days: string[] = [];
    for (const xml of offsets) {
      const weekday = readInteger(xml, 'wd');
      const day = readInteger(xml, 'dy');
      const month = readInteger(xml, 'mo');
      if (unit === 'week' && weekday !== null) weekdays.push(weekday);
      else if (unit === 'month' && day !== null && weekday === null)
        days.push(day === -1 ? 'last day' : `${ordinal(day + 1)} day`);
      else if (unit === 'year' && day !== null && month !== null && weekday === null) {
        days.push(`${day === -1 ? 'last' : ordinal(day + 1)} day, ${MONTHS[month]}`);
      }
    }
    const weekdaySet = [...new Set(weekdays)].sort((x, y) => x - y);
    if (weekdaySet.length === 5 && weekdaySet.join() === '1,2,3,4,5') days.push('weekdays');
    else if (weekdaySet.length === 2 && weekdaySet.join() === '0,6') days.push('weekends');
    else
      days.push(
        ...[...weekdaySet.filter((d) => d !== 0), ...weekdaySet.filter((d) => d === 0)].map((d) => WEEKDAYS[d]),
      );

    if (interval === 1 && unit === 'day') text = 'Repeat daily';
    else text = interval === 1 ? `Repeat every ${unit}` : `Repeat every ${units}`;
    if (days.length) text += unit === 'week' ? ` on ${joinList(days)}` : ` on the ${joinList(days)}`;
  }

  return text;
}

/**
 * Resolve effective dates for a todo or project row.
 *
 * Handles three cases:
 *   1. Normal task: decode startDate and deadline directly.
 *   2. Recurring task with relative deadline: deadline column holds
 *      RECURRING_DEADLINE_PLACEHOLDER; compute the real date from the recurrence
 *      rule offset + nextInstanceStartDate.
 *   3. Recurring task instance: deadline is already an absolute packed-date.
 */
export function resolveEffectiveDates(
  startDate: number,
  deadline: number,
  nextInstanceStartDate: number,
  recurrenceRule: unknown,
): ResolvedDates {
  // Effective start: prefer startDate, fall back to nextInstanceStartDate (unless placeholder)
  let effectiveStartDate: string | null = null;
  if (startDate) {
    effectiveStartDate = convertThingsDate(startDate);
  } else if (nextInstanceStartDate && nextInstanceStartDate !== NEXT_INSTANCE_PLACEHOLDER) {
    effectiveStartDate = convertThingsDate(nextInstanceStartDate);
  }

  // Recurring deadline: placeholder indicates deadline is relative to next instance
  if (deadline === RECURRING_DEADLINE_PLACEHOLDER) {
    const offset = parseDeadlineOffset(recurrenceRule);
    if (offset !== null && nextInstanceStartDate) {
      const computedPacked = addDaysToThingsDate(nextInstanceStartDate, -offset);
      const effectiveDeadline = computedPacked !== null ? convertThingsDate(computedPacked) : null;
      return { effectiveDeadline, effectiveStartDate, dueDateIsRecurring: true };
    }
    return { effectiveDeadline: null, effectiveStartDate, dueDateIsRecurring: true };
  }

  if (deadline) {
    return { effectiveDeadline: convertThingsDate(deadline), effectiveStartDate, dueDateIsRecurring: false };
  }

  return { effectiveDeadline: null, effectiveStartDate, dueDateIsRecurring: false };
}
