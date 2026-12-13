import { formatDuration, meetingDate, MeetingSummary, readMeeting, speakerNames } from "./meetings";

/**
 * A meeting with its summary and private notes, so the model can answer most
 * questions without a second call. Transcripts are left to get-meeting, since
 * they're long.
 */
export async function withDetails(meetings: MeetingSummary[]) {
  return mapLimited(meetings, 4, async (meeting) => {
    const detail = await readMeeting(meeting.id);
    return {
      id: meeting.id,
      title: meeting.title,
      startedAt: meetingDate(meeting).toISOString(),
      duration: formatDuration(meeting.durationMs),
      people: speakerNames(meeting),
      summary: detail.summary?.trim() || null,
      privateNotes: detail.privateNotes?.trim() || null,
    };
  });
}

/** Like Promise.all over a map, but with at most `limit` CLI processes at a time. */
async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * The CLI returns no meetings, rather than an error, for a date it can't read,
 * which would let the model report "no meetings" for a typo. Check dates first.
 */
export function checkDate(value: string | undefined, field: string): string | undefined {
  const date = value?.trim();
  if (!date) return undefined;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (day) {
    const [year, month, dayOfMonth] = day.slice(1).map(Number);
    const parsed = new Date(year, month - 1, dayOfMonth);
    if (parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === dayOfMonth) {
      return date;
    }
  } else if (/^\d{4}-\d{2}-\d{2}T/.test(date) && !Number.isNaN(Date.parse(date))) {
    return date;
  }
  throw new Error(`${field} must be a date as YYYY-MM-DD or ISO 8601, like 2026-01-31. Got "${date}".`);
}

export function clampLimit(limit: number | undefined, fallback: number, max: number): number {
  if (!limit || !Number.isFinite(limit)) return fallback;
  return Math.min(Math.max(Math.round(limit), 1), max);
}
