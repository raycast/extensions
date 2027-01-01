export type MeetingOccurrence = {
  occurrence_id: string;
  start_time: string;
};

// `GET /users/me/meetings?type=upcoming` returns one entry per session of a
// recurring meeting, all sharing the same `id`. The entry only carries the
// session's `start_time`, so its `occurrence_id` has to be looked up in the
// meeting's `occurrences` list.
export function findOccurrenceId(occurrences: MeetingOccurrence[] | undefined, startTime: string) {
  const target = new Date(startTime).getTime();

  return occurrences?.find((occurrence) => new Date(occurrence.start_time).getTime() === target)?.occurrence_id;
}

// Only the chosen session must disappear from the list, not every entry that
// shares the recurring meeting's `id`.
export function isSameSession(a: { id: string; start_time?: string }, b: { id: string; start_time?: string }) {
  return a.id === b.id && a.start_time === b.start_time;
}
