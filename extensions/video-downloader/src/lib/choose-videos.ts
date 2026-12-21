import { downloadedIds, playlistFolder, BATCH_LIMIT, type BatchPick } from "./batch-start.js";
import { PLAYLIST_LIMIT, UNTITLED, type Entry, type ReadResult } from "./batch-entries.js";
import { plural } from "./history-labels.js";
import { describeYtdlpError, type FriendlyError } from "../utils.js";

// What the chooser lists, ticks and says. Nothing here touches Raycast's UI.

export type Section = { title: string; playlist?: ReadResult["playlist"]; entries: Entry[] };

// One section per playlist, then one for every other link.
export function toSections(results: ReadResult[]): Section[] {
  const playlists = results.flatMap(({ playlist, entries }) =>
    playlist ? [{ title: playlist.title, playlist, entries }] : [],
  );
  const others = results.flatMap(({ playlist, entries }) => (playlist ? [] : entries));
  return [...playlists, { title: "Other links", entries: others }].filter(({ entries }) => entries.length > 0);
}

// The videos whose file is already in their playlist's folder.
export function downloadedKeys(results: ReadResult[], downloadFolder: string): Set<string> {
  const keys = new Set<string>();
  for (const { playlist, entries } of results) {
    if (!playlist) continue;
    const ids = downloadedIds(
      playlistFolder(downloadFolder, playlist.title, { url: playlist.url }),
      entries.map(({ id }) => id),
    );
    for (const { id, key } of entries) if (ids.has(id)) keys.add(key);
  }
  return keys;
}

export function initialTicks(results: ReadResult[], downloaded: ReadonlySet<string>): Set<string> {
  const ticks = new Set<string>();
  for (const { entries, preselect } of results) {
    for (const { key, unavailable } of entries) {
      if (unavailable || downloaded.has(key)) continue;
      if (preselect === "all" || preselect.keys.includes(key)) ticks.add(key);
    }
  }
  return ticks;
}

export function selectableKeys(sections: Section[]): Set<string> {
  return new Set(sections.flatMap(({ entries }) => entries.filter((e) => !e.unavailable).map(({ key }) => key)));
}

// The ticked videos, in the order the list shows them.
export function tickedPicks(sections: Section[], ticked: ReadonlySet<string>): BatchPick[] {
  return sections.flatMap(({ playlist, entries }) =>
    entries.filter(({ key, unavailable }) => !unavailable && ticked.has(key)).map((entry) => ({ entry, playlist })),
  );
}

// What stays ticked once a batch takes the first videos picked: everything
// picked that it left (Download All picks unticked videos too), and every
// other tick.
export function withoutSubmitted(ticked: ReadonlySet<string>, picks: BatchPick[]): Set<string> {
  const submitted = new Set(picks.slice(0, BATCH_LIMIT).map(({ entry }) => entry.key));
  const left = picks.slice(BATCH_LIMIT).map(({ entry }) => entry.key);
  return new Set([...ticked, ...left].filter((key) => !submitted.has(key)));
}

export function chooserTitle(selected: number, selectable: number, keys: string, noun = "videos"): string {
  if (selectable === 0) return `No ${noun} can be downloaded`;
  if (selected === 0) return `No ${noun} selected · ${keys} to select all`;
  if (selected > BATCH_LIMIT) return `${selected} selected · first ${BATCH_LIMIT} download · ${keys}`;
  return `${selected} selected · ${keys} to download`;
}

export function sectionSubtitle(section: Section, ticked: ReadonlySet<string>): string {
  const count = `${tickedPicks([section], ticked).length} of ${selectableKeys([section]).size}`;
  const total = section.playlist?.total ?? 0;
  // Not the number of entries: one listed in an earlier section, or that yt-dlp
  // skipped, was still read.
  return total > PLAYLIST_LIMIT ? `${count} · First ${PLAYLIST_LIMIT} of ${total}` : count;
}

// "audio files" when every entry is known to have no video, else "videos".
export function mediaNoun(entries: Entry[]): "audio files" | "videos" {
  return entries.length > 0 && entries.every(({ audio }) => audio) ? "audio files" : "videos";
}

export function startedToast(counts: { started: number; conflicts: number; total: number; audio?: boolean }): {
  title: string;
  message?: string;
} {
  const { started, conflicts, total, audio } = counts;
  const running = conflicts ? `${conflicts} Already Running` : undefined;
  if (total > BATCH_LIMIT) {
    return {
      title: `Downloading the first ${BATCH_LIMIT} of ${total} ${audio ? "audio files" : "videos"}`,
      message: running,
    };
  }
  return { title: [`Started ${plural(started, audio ? "Audio File" : "Video")}`, running].filter(Boolean).join(", ") };
}

export function alreadyRunningMessage(total: number, audio = false): string {
  const [one, many] = audio ? ["audio file", "audio files"] : ["video", "videos"];
  if (total > BATCH_LIMIT) return `The first ${BATCH_LIMIT} of ${total} ${many} are already running.`;
  return total === 1 ? `This ${one} is already running.` : `All ${total} ${many} are already running.`;
}

export function readingTitle(done: number, total: number): string {
  return total === 1 ? "Reading Playlist…" : `Reading Links, ${done} of ${total}`;
}

export function readProblems(failures: { link: string; reason: string }[]): {
  title: string;
  message: string;
  problems: string;
} {
  return {
    title: `Couldn’t Read ${plural(failures.length, "Link")}`,
    message: failures.map(({ link }) => link).join(", "),
    problems: failures.map(({ link, reason }) => `${link}: ${reason}`).join("\n"),
  };
}

// The title describeYtdlpError gives when its message is only yt-dlp's own output.
const UNRECOGNIZED = describeYtdlpError("").title;

// What to say when no link could be read. A reason is given only when every link
// has the same one.
export function totalReadFailure(failures: { link: string; error: FriendlyError }[]): {
  title: string;
  toastTitle: string;
  message: string;
  needsUpdate: boolean;
} {
  const outdated = failures.find(({ error }) => error.needsUpdate)?.error;
  if (outdated) {
    return { title: outdated.title, toastTitle: outdated.title, message: outdated.message, needsUpdate: true };
  }
  const isOne = failures.length === 1;
  const { title, message } = failures[0].error;
  const isShared = failures.every(({ error }) => error.message === message);
  const reason = title === UNRECOGNIZED ? `${isOne ? "It" : "They"} may be private or need you signed in.` : message;
  return {
    title: isOne ? "Couldn’t read this playlist" : "Couldn’t read these links",
    toastTitle: isOne ? "Couldn’t Read Playlist" : `Couldn’t Read ${plural(failures.length, "Link")}`,
    message: isShared ? reason : failures.map(({ link }) => link).join(", "),
    needsUpdate: false,
  };
}

// The last part of a link, when it is words: "/artist/some-song" shows as "some song".
function linkName(url: string): string | undefined {
  if (!URL.canParse(url)) return undefined;
  const last = new URL(url).pathname.split("/").filter(Boolean).pop();
  if (!last || !/[-_]/.test(last)) return undefined;
  try {
    return decodeURIComponent(last).replace(/[-_]+/g, " ").trim() || undefined;
  } catch {
    return undefined;
  }
}

export function selectActionTitle({ audio }: Entry, isTicked: boolean): string {
  return `${isTicked ? "Deselect" : "Select"} ${audio ? "Audio File" : "Video"}`;
}

export function downloadActionTitle(ticked: number, selectable: number): string {
  return ticked === selectable ? "Download All" : "Download Selected";
}

export function entryTitle({ title, name, id, url }: Entry): string {
  return title === UNTITLED ? (name ?? linkName(url) ?? id) : title;
}

export function durationText(seconds: number): string {
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const padded = (value: number) => String(value).padStart(2, "0");
  return `${hours ? `${hours}:${padded(minutes)}` : minutes}:${padded(total % 60)}`;
}
