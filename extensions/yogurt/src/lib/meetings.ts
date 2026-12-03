import { z } from "zod";
import { callYogurt, type Call } from "./mcp";
import { refusal, states, YogurtError } from "./errors";

const timestamp = z
  .string()
  .refine((value) => Number.isFinite(Date.parse(value)));
const attendee = z.object({ name: z.string(), email: z.string().nullable() });
const meeting = z.object({
  id: z.string().min(1),
  title: z.string(),
  start: timestamp,
  end: timestamp.nullable(),
  attendees: z.array(attendee),
  recording: z.boolean(),
});
const details = meeting.extend({
  summary: z.string().nullable(),
  myNotes: z.string(),
});
const hit = z.object({
  meeting_id: z.string().min(1),
  title: z.string(),
  start: timestamp,
  snippet: z.string(),
});
const event = z.object({
  event_id: z.string().min(1),
  title: z.string(),
  start: timestamp,
  end: timestamp,
  attendees: z.array(attendee),
  calendar: z.string().nullable(),
  meeting_id: z.string().nullable(),
});
const answer = z.object({
  answer: z.string(),
  note: z.string().optional(),
  sources: z.array(
    z.object({
      n: z.number().int().positive(),
      meeting_id: z.string().min(1),
      title: z.string(),
      start: timestamp,
      at: z.string().nullable(),
      excerpt: z.string().nullable(),
    }),
  ),
});
export type Meeting = z.infer<typeof details>;
export type MeetingRow = {
  id: string;
  title: string;
  start: string;
  snippet?: string;
};
export type CalendarMeeting = z.infer<typeof event>;
export type Answer = z.infer<typeof answer>;
export type RecordingAction = "start" | "stop" | "pause" | "resume";

function parse<T>(schema: z.ZodType<T>, text: string): T {
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    throw new YogurtError(states.invalid);
  }
}
function input(value: string, max: number): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max)
    throw new YogurtError(`You can enter between 1 and ${max} characters.`);
  return trimmed;
}
function limit(value = 100): number {
  if (!Number.isInteger(value) || value < 1 || value > 100)
    throw new YogurtError("You can request between 1 and 100 meetings.");
  return value;
}

export function meetingsApi(call: Call = callYogurt) {
  return {
    async recent(before?: string, count = 100, signal?: AbortSignal) {
      if (before && !timestamp.safeParse(before).success)
        throw new YogurtError(
          "You can use an ISO date to request older meetings.",
        );
      const rows = parse(
        z.array(meeting),
        await call(
          "list_meetings",
          { limit: limit(count), ...(before ? { before } : {}) },
          signal,
        ),
      );
      return rows.sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
    },
    async search(
      query: string,
      count = 100,
      signal?: AbortSignal,
    ): Promise<MeetingRow[]> {
      return parse(
        z.array(hit),
        await call(
          "search",
          { query: input(query, 4000), limit: limit(count) },
          signal,
        ),
      ).map(({ meeting_id, ...row }) => ({ id: meeting_id, ...row }));
    },
    async meeting(id: string, signal?: AbortSignal) {
      return parse(
        details,
        await call("get_meeting", { id: input(id, 64) }, signal),
      );
    },
    transcript(id: string, signal?: AbortSignal) {
      return call(
        "get_transcript",
        { id: input(id, 64), format: "text" },
        signal,
      );
    },
    markdown(id: string) {
      return call("export_meeting", { id: input(id, 64), side: "summary" });
    },
    async upcoming(signal?: AbortSignal) {
      const text = await call("upcoming_meetings", {}, signal);
      if (/Yogurt (can't read the calendar|has no calendar)/.test(text))
        throw refusal(text);
      return parse(z.array(event), text).sort(
        (a, b) => Date.parse(a.start) - Date.parse(b.start),
      );
    },
    async ask(question: string, signal?: AbortSignal) {
      return parse(
        answer,
        await call("ask", { question: input(question, 4000) }, signal),
      );
    },
    async recording(action: RecordingAction, eventId?: string) {
      const text = await call(
        `${action}_recording`,
        action === "start" && eventId ? { event_id: input(eventId, 1024) } : {},
      );
      if (action === "start") parse(meeting, text);
      return {
        start: "Yogurt is recording.",
        stop: "Recording has stopped.",
        pause: "Recording is paused.",
        resume: "Recording has resumed.",
      }[action];
    },
  };
}
export const api = meetingsApi();
export function dateLabel(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
export function markdownText(value: string): string {
  return value.replace(/[\\`*_{}[\]()<>#!|]/g, "\\$&").replace(/[\r\n]+/g, " ");
}
export function meetingMarkdown(value: Meeting): string {
  const notes = value.myNotes.trim();
  const body =
    [value.summary?.trim(), notes && `## My notes\n\n${notes}`]
      .filter(Boolean)
      .join("\n\n") || "This meeting has no summary yet.";
  return `# ${markdownText(value.title || "Untitled meeting")}\n\n${dateLabel(value.start)}\n\n${value.attendees.map((person) => markdownText(person.name || person.email || "")).join(", ") || "No attendees were listed."}\n\n${body}`;
}
export function answerMarkdown(value: Answer): string {
  return `${value.answer || "Yogurt found no answer in your meetings."}${value.note ? "\n\nThe answer stopped before it was complete." : ""}\n\n## Meetings used\n\n${value.sources.length ? value.sources.map((source) => `### [${source.n}] ${markdownText(source.title)}\n\n${dateLabel(source.start)}${source.at ? ` · ${markdownText(source.at)}` : ""}${source.excerpt ? `\n\n${markdownText(source.excerpt)}` : ""}`).join("\n\n") : "No meetings were cited."}`;
}
