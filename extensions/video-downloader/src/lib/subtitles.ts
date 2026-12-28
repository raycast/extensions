import fs from "node:fs";
import path from "node:path";
import type { Video } from "../types.js";

// "written" is a track someone made (yt-dlp's `subtitles`); "auto" is one the
// site generated from speech (`automatic_captions`), and on YouTube the
// original-language one is keyed `<lang>-orig`.
export type SubtitleKind = "written" | "auto";
export type SubtitleChoice = { kind: SubtitleKind; code: string };
export type SubtitleTrack = SubtitleChoice & { name: string };
export type SubtitleTracks = { written: SubtitleTrack[]; auto: SubtitleTrack[] };

type TrackList = Record<string, { ext?: string; name?: string }[]> | undefined;

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });

function languageName(code: string): string {
  try {
    return languageNames.of(code) ?? code;
  } catch {
    return code;
  }
}

// A code comes from the site and becomes part of a file name, so one that could
// name a folder isn't offered.
const isFileNameSafe = (code: string) => !/[/\\\p{Cc}]/u.test(code);

function toTracks(list: TrackList, kind: SubtitleKind): SubtitleTrack[] {
  return Object.entries(list ?? {})
    .filter(
      ([code, entries]) => code !== "live_chat" && isFileNameSafe(code) && Array.isArray(entries) && entries.length > 0,
    )
    .map(([code, entries]) => ({ kind, code, name: entries.find((e) => e.name)?.name ?? languageName(code) }));
}

export function listSubtitleTracks(video: Video): SubtitleTracks {
  const auto = toTracks(video.automatic_captions, "auto");
  const isOriginal = (track: SubtitleTrack) => track.code.endsWith("-orig");
  return {
    written: toTracks(video.subtitles, "written"),
    auto: [...auto.filter(isOriginal), ...auto.filter((track) => !isOriginal(track))],
  };
}

export function subtitleChoiceValue(choice: SubtitleChoice): string {
  return `${choice.kind}:${choice.code}`;
}

export function parseSubtitleChoice(value: string | undefined): SubtitleChoice | undefined {
  const match = /^(written|auto):(.+)$/.exec(value ?? "");
  return match ? { kind: match[1] as SubtitleKind, code: match[2] } : undefined;
}

const baseLanguage = (code: string) => code.split("-")[0].toLowerCase();

// A written track in the user's language, else the original auto-generated
// track, else whatever the video has.
export function defaultSubtitleChoice(tracks: SubtitleTracks, locale: string): SubtitleChoice | undefined {
  const wanted = baseLanguage(locale);
  const pick =
    tracks.written.find((track) => baseLanguage(track.code) === wanted) ??
    tracks.auto.find((track) => track.code.endsWith("-orig")) ??
    tracks.written[0] ??
    tracks.auto[0];
  return pick && { kind: pick.kind, code: pick.code };
}

// yt-dlp reads --sub-langs as regular expressions, so the code is escaped to
// match only itself. SRT when the site offers it, converted to SRT otherwise.
export function subtitleArgs(choice: SubtitleChoice): string[] {
  return [
    choice.kind === "written" ? "--write-subs" : "--write-auto-subs",
    "--sub-langs",
    choice.code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    "--sub-format",
    "srt/best",
    "--convert-subs",
    "srt",
  ];
}

// yt-dlp names a subtitle file after the media file without its extension.
export function subtitleBase(mediaPath: string): string {
  return mediaPath.slice(0, mediaPath.length - path.extname(mediaPath).length);
}

export function subtitlePath(base: string, code: string): string {
  return `${base}.${code}.srt`;
}

// Copied beside the old file, then renamed over it, so a copy that fails partway
// (a full disk) leaves the old file alone. The temporary name is short because
// `file` can already be as long as a name is allowed to be.
export function moveSubtitles(downloaded: string, file: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const partial = path.join(path.dirname(file), `.${path.basename(path.dirname(downloaded))}.part`);
  try {
    fs.copyFileSync(downloaded, partial);
    fs.renameSync(partial, file);
  } finally {
    fs.rmSync(partial, { force: true });
  }
}

// The codes of the .srt files beside a media file, from its folder's entries.
// macOS can store an accented name decomposed, so both sides are normalized.
export function subtitleCodesBeside(base: string, entries: string[]): string[] {
  const prefix = `${path.basename(base)}.`.normalize("NFC");
  return entries
    .map((entry) => entry.normalize("NFC"))
    .filter((entry) => entry.startsWith(prefix) && entry.endsWith(".srt"))
    .map((entry) => entry.slice(prefix.length, -".srt".length))
    .filter((code) => /^[A-Za-z0-9_-]+$/.test(code))
    .sort();
}

const MAX_ROW_TAGS = 4;

// One tag per language for a list row, and the codes that don't fit. The count
// takes a tag's place, so it always stands for two or more. The
// original track ("en-orig") shares its language's tag.
export function subtitleTags(codes: string[]): { shown: { code: string; label: string }[]; rest: string[] } {
  const label = (code: string) => code.replace(/-orig$/, "").toUpperCase();
  const tags = codes
    .map((code) => ({ code, label: label(code) }))
    .filter((tag, index, all) => all.findIndex((other) => other.label === tag.label) === index);
  const count = tags.length > MAX_ROW_TAGS ? MAX_ROW_TAGS - 1 : tags.length;
  return { shown: tags.slice(0, count), rest: tags.slice(count).map((tag) => tag.code) };
}

// Where a language sits in a palette of `size` colors, the same everywhere. The
// common languages take turns, so they differ from each other; the rest go by
// their letters.
const COMMON_LANGUAGES = ["en", "es", "ja", "pt", "de", "fr", "ko", "zh", "it", "ru", "hi", "ar"];

export function languageColorIndex(code: string, size: number): number {
  const language = baseLanguage(code);
  const common = COMMON_LANGUAGES.indexOf(language);
  const position = common >= 0 ? common : [...language].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return position % size;
}

export function subtitleLanguageName(code: string): string {
  return code.endsWith("-orig") ? `${languageName(code.slice(0, -"-orig".length))} (Original)` : languageName(code);
}
