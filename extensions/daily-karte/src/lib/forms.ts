import {
  createId,
  isValidCard,
  isValidRecordingTime,
  parseDurationInput,
  prepareEntry,
  type Card,
  type Entry,
} from "daily-karte";
import type { RecordAttempt, RecordResult, Versioned } from "./firestore";

export function durationInput(value: string): number | null {
  const duration = parseDurationInput(value);
  if (duration === undefined) throw new Error("Enter a duration between 1 and 1440 whole minutes, or leave it blank.");
  return duration;
}

export interface CardValues {
  name: string;
  duration: string;
  icon: string;
  emoji: string;
  color: string;
}

export function cardFromValues(id: string, values: CardValues): Card {
  const name = values.name.trim();
  if (!name || name.length > 32) throw new Error("Enter an activity name between 1 and 32 characters.");
  const card = {
    id,
    name,
    duration: durationInput(values.duration),
    icon: values.icon === "custom" ? `emoji:${values.emoji.trim()}` : values.icon,
    color: values.color,
  };
  if (!isValidCard(card)) throw new Error("Choose a valid icon, emoji, and activity color.");
  return card;
}

interface Account {
  uid: string;
  projectId: string;
}

export interface RecordingFields {
  duration: string;
  end: Date | null;
  note: string;
}

export interface RecordingCandidate extends Account {
  entry: Entry;
  previous?: Versioned<Entry>;
  attempt: RecordAttempt;
  signature: string;
}

export function prepareRecording(
  { uid, projectId, card, previous }: Account & { card: Card; previous?: Versioned<Entry> },
  values: RecordingFields,
  retry?: RecordingCandidate,
  now = Date.now(),
): RecordingCandidate {
  const end = values.end?.getTime();
  if (end === undefined || !isValidRecordingTime(end, now))
    throw new Error("Choose an ending time that is not in the future.");
  const duration = durationInput(values.duration);
  if (values.note.length > 500) throw new Error("Keep the note within 500 characters.");
  const signature = JSON.stringify([
    uid,
    projectId,
    card.id,
    card.name,
    card.duration,
    card.color,
    card.icon,
    previous?.record.id,
    previous?.updateTime,
    duration,
    end,
    values.note,
  ]);
  if (retry?.signature === signature) return retry;
  const target = previous ? { previous: previous.record } : { card, id: createId() };
  const prepared = prepareEntry(target, { now, end, duration, note: values.note });
  if ("error" in prepared) throw new Error("The activity is invalid and was not saved.");
  return { uid, projectId, signature, attempt: {}, previous, entry: prepared.entry };
}

export function saveRecording(
  candidate: RecordingCandidate,
  writer: Account & {
    record(entry: Entry, previous: Versioned<Entry> | undefined, attempt: RecordAttempt): Promise<RecordResult>;
  },
) {
  if (writer.uid !== candidate.uid || writer.projectId !== candidate.projectId)
    throw new Error("The account changed. Reopen Record Activity before saving.");
  return writer.record(candidate.entry, candidate.previous, candidate.attempt);
}
