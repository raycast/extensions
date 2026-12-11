import { formatDuration, formatTranscript, meetingDate, readMeeting, speakerNames } from "../meetings";

type Input = {
  /** The meeting's id, exactly as list-meetings or search-meetings return it. Omit it for the latest meeting. */
  id?: string;
  /**
   * Include the full transcript. Only ask for it when the summary and notes
   * can't answer the question, such as who said something or exact wording.
   */
  includeTranscript?: boolean;
};

// Models sometimes pass a word like "latest" for the id. Treat those as no id, which reads the
// latest meeting. Anything else that isn't an id is refused, so a title is never answered with
// the wrong meeting.
const LATEST = new Set(["latest", "last", "recent", "most recent", "newest"]);

function resolveId(raw: string | undefined): string | undefined {
  const id = raw?.trim() ?? "";
  if (!id || LATEST.has(id.toLowerCase())) return undefined;
  const hex = id.replace(/-/g, "");
  if (/^[0-9a-f]+$/i.test(hex)) return hex;
  throw new Error(`"${id}" isn't a meeting id. Use search-meetings or list-meetings to find the meeting's id.`);
}

/** Read one Superwhisper meeting: its summary, private notes, people and, if asked, its transcript. */
export default async function tool(input: Input) {
  const meeting = await readMeeting(resolveId(input.id), {
    transcript: input.includeTranscript,
  });
  return {
    id: meeting.id,
    title: meeting.title,
    startedAt: meetingDate(meeting).toISOString(),
    duration: formatDuration(meeting.durationMs),
    people: speakerNames(meeting),
    summary: meeting.summary?.trim() || null,
    privateNotes: meeting.privateNotes?.trim() || null,
    transcript: input.includeTranscript ? formatTranscript(meeting) || null : undefined,
  };
}
