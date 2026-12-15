import { Toast, Tool, showToast } from "@raycast/api";

import { parseError } from "@/utils/error";
import { AudioTags, writeTags } from "@/utils/tags";

type Input = {
  /**
   * The path to the audio file
   * Make sure to use absolute path of file system (e.g. /Users/user/Music/Artist/Album/Track.mp3)
   */
  path: string;
  /**
   * The title of the audio file
   */
  title?: string;
  /**
   * The artist of the audio file
   */
  artist?: string;
  /**
   * The album of the audio file
   */
  album?: string;
  /**
   * The performer info (album artist) of the audio file; several artists are separated by semicolons
   */
  performerInfo?: string;
  /**
   * The composer of the audio file; several composers are separated by semicolons
   */
  composer?: string;
  /**
   * The genre of the audio file; several genres are separated by semicolons
   */
  genre?: string;
  /**
   * The year of the audio file (e.g. 2021); of a full date, only the year is kept
   */
  year?: string;
  /**
   * The track number of the audio file (e.g. 1/12)
   */
  trackNumber?: string;
  /**
   * The part of set of the audio file (e.g. 1/2)
   */
  partOfSet?: string;
  /**
   * The comment of the audio file
   * The comment should be an object with the language and the text
   * The language is a 3-letter ISO-639-2 code (e.g. eng)
   */
  comment?: {
    language?: string;
    text: string;
  };
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  return {
    info: Object.entries(input).map(([key, value]) => {
      if (key === "comment" && typeof value === "object" && "text" in value) {
        return { name: key, value: value.text };
      }
      return { name: key, value: value?.toString() };
    }),
    message: `Are you sure you want to update the tags of the selected audio file with the following fields?`,
  };
};

/**
 * Splits a number with an optional total, such as `1/12`.
 * A number without a total removes the total, an empty string removes both.
 */
function numberPair(value: string | undefined): [string | undefined, string | undefined] {
  if (value === undefined) return [undefined, undefined];
  const [number, total = ""] = value.split("/").map((part) => part.trim());
  return [number, total];
}

/** The year of a year or a date, such as `2021-03-04`. */
function yearOf(value: string | undefined) {
  return value?.trim().match(/^(\d{4})-\d{2}(-\d{2})?$/)?.[1] ?? value;
}

/** An ISO-639-2 language code, or undefined to keep the language of the comment. */
function languageOf(value: string | undefined) {
  return value && /^[a-z]{3}$/i.test(value.trim()) ? value.trim().toLowerCase() : undefined;
}

/**
 * This tool gets the selected Finder items and updates the tags of the selected audio file
 */
export default async function editId3Tags(input: Input) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Updating tags" });
  const { path, performerInfo, year, trackNumber, partOfSet, comment, ...rest } = input;
  const [track, trackTotal] = numberPair(trackNumber);
  const [disc, discTotal] = numberPair(partOfSet);

  const tags: Partial<AudioTags> = {
    ...rest,
    year: yearOf(year),
    albumArtist: performerInfo,
    trackNumber: track,
    trackTotal,
    discNumber: disc,
    discTotal,
    comment: comment?.text,
  };

  try {
    await writeTags(path, tags, languageOf(comment?.language));
    toast.style = Toast.Style.Success;
    toast.title = "Successfully updated tags 🎉";
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Failed to update tags 😥";
    toast.message = parseError(error);
    throw error;
  }
}
