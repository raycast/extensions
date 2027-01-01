import { getApplications, getPreferenceValues, open } from "@raycast/api";
import { execFile } from "child_process";
import { existsSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { SUPERWHISPER_BUNDLE_ID, SUPERWHISPER_SETAPP_BUNDLE_ID } from "./utils";

export const CLI_INSTALL_COMMAND = "curl -fsSL https://superwhisper.com/install-cli.sh | bash";
export const CLI_DOCS_URL = "https://superwhisper.com/docs/get-started/cli";

// The install script writes to /usr/local/bin, or ~/.local/bin when that isn't writable.
// Raycast doesn't inherit the login shell's PATH, so look in the known places instead.
const CANDIDATE_PATHS = [
  "/usr/local/bin/superwhisper",
  join(homedir(), ".local", "bin", "superwhisper"),
  "/opt/homebrew/bin/superwhisper",
];

export class CliNotFoundError extends Error {
  constructor() {
    super("The Superwhisper CLI isn't installed.");
    this.name = "CliNotFoundError";
  }
}

export class CliPathError extends Error {
  constructor(path: string) {
    super(`There's no Superwhisper CLI at ${path}. Check its location in the extension's preferences.`);
    this.name = "CliPathError";
  }
}

export type Speaker = { channel: string; number: number; name: string };

export type MeetingSummary = {
  id: string;
  datetime: string;
  durationMs: number;
  title: string;
  attendees: string[];
  indexedSpeakerNames: string[];
};

export type TranscriptSegment = { start: number; end: number; speaker: number; text: string };

export type Meeting = MeetingSummary & {
  speakers?: Speaker[];
  summary?: string;
  privateNotes?: string;
  segments?: TranscriptSegment[];
};

function findCli(): string {
  const { cliPath } = getPreferenceValues<Preferences>();
  if (cliPath && cliPath.trim()) {
    const explicit = cliPath.trim();
    if (!existsSync(explicit)) throw new CliPathError(explicit);
    return explicit;
  }
  const found = CANDIDATE_PATHS.find((path) => existsSync(path));
  if (!found) throw new CliNotFoundError();
  return found;
}

function run(args: string[]): Promise<string> {
  let cli: string;
  try {
    cli = findCli();
  } catch (error) {
    return Promise.reject(error);
  }
  return new Promise((resolve, reject) => {
    execFile(cli, args, { maxBuffer: 64 * 1024 * 1024, timeout: 20_000 }, (error, stdout, stderr) => {
      if (error) {
        const message = stderr.trim().replace(/^Error:\s*/, "") || error.message;
        reject(new Error(message));
        return;
      }
      resolve(stdout);
    });
  });
}

async function runJson<T>(args: string[]): Promise<T> {
  return JSON.parse(await run([...args, "--json"])) as T;
}

export type ListOptions = { limit?: number; since?: string; before?: string };

function listArgs({ limit, since, before }: ListOptions): string[] {
  const args: string[] = [];
  if (limit) args.push("--limit", String(limit));
  if (since) args.push("--since", since);
  if (before) args.push("--before", before);
  return args;
}

export function listMeetings(options: ListOptions = {}): Promise<MeetingSummary[]> {
  return runJson<MeetingSummary[]>(["meetings", ...listArgs(options)]);
}

/**
 * Turns what someone types into an FTS5 query that can't fail to parse.
 * Each word is quoted, so characters like `-`, `:` and `"` are matched as text,
 * and the last word matches as a prefix so results follow the typing.
 */
export function toSearchQuery(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words
    .map((word, index) => {
      const quoted = `"${word.replace(/"/g, '""')}"`;
      return index === words.length - 1 ? `${quoted}*` : quoted;
    })
    .join(" ");
}

export function searchMeetings(text: string, options: ListOptions = {}): Promise<MeetingSummary[]> {
  const query = toSearchQuery(text);
  if (!query) return listMeetings(options);
  return runJson<MeetingSummary[]>(["meetings", "search", query, ...listArgs(options)]);
}

/** Reads one meeting, or the latest when `id` is empty. */
export function readMeeting(id?: string, options: { transcript?: boolean } = {}): Promise<Meeting> {
  const args = ["meetings", "read"];
  if (id?.trim()) args.push(id.trim());
  if (options.transcript) args.push("--transcript");
  return runJson<Meeting>(args);
}

/** The database stores meeting times in UTC without a zone, like `2026-12-10 11:31:24.000`. */
export function meetingDate(meeting: Pick<MeetingSummary, "datetime">): Date {
  return new Date(`${meeting.datetime.replace(" ", "T")}Z`);
}

export function formatDuration(durationMs: number): string {
  const minutes = Math.round(durationMs / 60_000);
  if (minutes < 1) return "<1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
}

export function speakerNames(meeting: MeetingSummary): string[] {
  return [...new Set([...meeting.attendees, ...meeting.indexedSpeakerNames].filter(Boolean))];
}

function formatTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0");
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** One paragraph per turn, with consecutive segments from the same speaker joined. */
export function formatTranscript(meeting: Meeting): string {
  const names = new Map((meeting.speakers ?? []).map((speaker) => [speaker.number, speaker.name]));
  // One person can have several speaker numbers, such as one per audio channel, so join by name.
  const turns: { name: string; start: number; text: string[] }[] = [];
  for (const segment of meeting.segments ?? []) {
    const text = segment.text.trim();
    if (!text) continue;
    const name = names.get(segment.speaker) || `Speaker ${segment.speaker + 1}`;
    const last = turns[turns.length - 1];
    if (last && last.name === name) {
      last.text.push(text);
    } else {
      turns.push({ name, start: segment.start, text: [text] });
    }
  }
  return turns.map((turn) => `${turn.name} (${formatTimestamp(turn.start)}): ${turn.text.join(" ")}`).join("\n\n");
}

/** The first line of the summary that isn't a heading, for previews. */
export function summaryPreview(summary: string | undefined): string {
  const line = (summary ?? "")
    .split("\n")
    .map((text) => text.trim())
    .find((text) => text && !text.startsWith("#"));
  return line?.replace(/^[-*]\s+(\[[ x]\]\s+)?/, "") ?? "";
}

/**
 * Superwhisper has no link that starts a meeting, so this brings the app forward,
 * where the Meetings tab's + button starts one.
 */
export async function openSuperwhisper() {
  const app = (await getApplications()).find(
    ({ bundleId }) => bundleId === SUPERWHISPER_BUNDLE_ID || bundleId === SUPERWHISPER_SETAPP_BUNDLE_ID,
  );
  if (!app) throw new Error("Superwhisper isn't installed.");
  await open(app.path);
}
