import type { ICommonTagsResult } from "music-metadata";
import { MediaFile, parseFile } from "music-metadata";

/**
 * The tags shown and edited by the extension, as text.
 * An empty string means the tag is not set.
 */
export interface AudioTags {
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  composer: string;
  genre: string;
  year: string;
  trackNumber: string;
  trackTotal: string;
  discNumber: string;
  discTotal: string;
  comment: string;
}

/** Tag types which cannot be updated in place and are replaced by an ID3v2.4 tag. */
const LEGACY_ID3 = ["ID3v2.2", "ID3v2.3", "ID3v1"];

/** Containers whose tag is ID3: an older ID3 tag in these is replaced by an ID3v2.4 tag. */
const ID3_CONTAINERS = ["MPEG", "ADTS", "WAVE"];

/** Separates the values of a field which holds several, such as two genres. */
const LIST_SEPARATOR = "; ";

function numberText(value: number | undefined) {
  return value ? String(value) : "";
}

/** The comment shown and edited: the first one which holds text. */
function shownComment(common: ICommonTagsResult) {
  return common.comments?.find((comment) => comment.text);
}

function fromCommon(common: ICommonTagsResult): AudioTags {
  return {
    title: common.title ?? "",
    artist: common.artist ?? "",
    album: common.album ?? "",
    albumArtist: common.albumArtist ?? "",
    composer: common.composers?.join(LIST_SEPARATOR) ?? "",
    genre: common.genres?.join(LIST_SEPARATOR) ?? "",
    year: numberText(common.year),
    trackNumber: numberText(common.trackNumber),
    trackTotal: numberText(common.trackTotal),
    discNumber: numberText(common.discNumber),
    discTotal: numberText(common.discTotal),
    comment: shownComment(common)?.text ?? "",
  };
}

/** Whether the text is a positive whole number, such as a track number or a year. */
export function isPositiveInteger(value: string) {
  return /^\s*\d+\s*$/.test(value) && Number(value) > 0;
}

/** A number, or `null` to remove the tag; any other text is refused. */
function toNumber(value: string, name: string) {
  if (value.trim() === "") return null;
  if (!isPositiveInteger(value)) throw new Error(`${name} must be a positive whole number: "${value}"`);
  return Number(value);
}

/** A single text value, or `null` to remove the tag. */
function toText(value: string) {
  return value.trim() === "" ? null : value;
}

/** A list holding one text value, or `null` to remove the tag. */
function toList(value: string) {
  return value.trim() === "" ? null : [value];
}

/** The values of a field which holds several, separated by semicolons, or `null` to remove the tag. */
function toValues(value: string) {
  const values = value
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part !== "");
  return values.length === 0 ? null : values;
}

/**
 * Reads the tags of an audio file, whatever its format.
 * @param path - The path to the audio file.
 * @returns The tags of the file.
 */
export async function readTags(path: string): Promise<AudioTags> {
  const { common } = await parseFile(path, { duration: false, skipCovers: true });
  return fromCommon(common);
}

/**
 * Writes the given tags to an audio file; tags which are not given are left as they are.
 * An empty string removes the tag.
 *
 * MP3 is written as ID3v2.4: an ID3v2.2 or ID3v2.3 tag is replaced by an ID3v2.4 tag
 * holding the same tags, and a trailing ID3v1 tag is removed.
 * Fields which hold several values, album artist, genre and composer, are separated by semicolons.
 * The file is replaced only when the new file has been written completely.
 * @param path - The path to the audio file.
 * @param tags - The tags to write.
 * @param commentLanguage - The ISO-639-2 language of the comment; by default the language it has, or English.
 */
export async function writeTags(path: string, tags: Partial<AudioTags>, commentLanguage?: string) {
  const file = await MediaFile.open(path, { duration: false });
  // The common tags are saved as a patch: `null` removes a tag, a missing one is left as it is.
  const edits: Record<string, unknown> = {};

  if (tags.title !== undefined) edits.title = toText(tags.title);
  if (tags.artist !== undefined) {
    edits.artist = toText(tags.artist);
    // The list of artists would otherwise give back the previous artist.
    edits.artists = toList(tags.artist);
  }
  if (tags.album !== undefined) edits.album = toText(tags.album);
  if (tags.albumArtist !== undefined) {
    // The album artist is written as typed, and its artists, separated by semicolons, as a list.
    edits.albumArtist = toText(tags.albumArtist);
    edits.albumArtists = toValues(tags.albumArtist);
  }
  if (tags.composer !== undefined) edits.composers = toValues(tags.composer);
  if (tags.genre !== undefined) edits.genres = toValues(tags.genre);
  if (tags.year !== undefined) {
    const year = toNumber(tags.year, "Year");
    edits.year = year;
    edits.date = year === null ? null : String(year);
  }
  if (tags.trackNumber !== undefined) edits.trackNumber = toNumber(tags.trackNumber, "Track number");
  if (tags.trackTotal !== undefined) edits.trackTotal = toNumber(tags.trackTotal, "Track total");
  if (tags.discNumber !== undefined) edits.discNumber = toNumber(tags.discNumber, "Disc number");
  if (tags.discTotal !== undefined) edits.discTotal = toNumber(tags.discTotal, "Disc total");
  if (tags.comment !== undefined) {
    // Only the comment which is shown is changed, other comments are kept.
    const comments = file.metadata.common.comments ?? [];
    const shown = shownComment(file.metadata.common);
    const others = comments.filter((comment) => comment !== shown);
    const language = commentLanguage ?? shown?.language ?? "eng";
    const edited = toText(tags.comment) === null ? [] : [{ ...shown, language, text: tags.comment }];
    edits.comments = others.length + edited.length === 0 ? null : [...edited, ...others];
  }

  Object.assign(file.metadata.common, edits);
  const { container = "", tagTypes = [] } = file.metadata.format;
  await file.save({
    // An MP3 or WAV file gets one ID3v2.4 tag in place of an older ID3 tag.
    replaceId3: ID3_CONTAINERS.includes(container) && tagTypes.some((type) => LEGACY_ID3.includes(type)),
    // An ID3 tag in front of a FLAC file, which other tag editors write, is moved to its Vorbis comments.
    stripFlacId3: container === "FLAC",
  });
}
