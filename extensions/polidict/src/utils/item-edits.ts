import { FIELD_LIMITS } from "../constants";
import type { ItemDefinition } from "../types";

const withoutSpaces = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/u;

/** One character is a whole word in Chinese, Japanese and Korean; elsewhere it's a typing start. */
export function isLongEnoughToLookUp(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length >= 2 || withoutSpaces.test(trimmed);
}

/** whisper-cpp takes the bare language ("es"), not the locale ("es-ES"). */
export function whisperLanguage(languageCode: string): string {
  return languageCode.split("-")[0].toLowerCase();
}

const meaningKey = ({ definition, translation }: ItemDefinition) =>
  [definition, translation].map((part) => (part ?? "").trim().replace(/\s+/g, " ").toLowerCase()).join("\n");

/**
 * Give replacement meanings the ids of the saved meanings with the same text, because the server
 * keeps practice progress by meaning id and starts a meaning without one from zero.
 */
export function keepMeaningIds(
  saved: ItemDefinition[] | undefined,
  replacement: ItemDefinition[] | undefined,
): ItemDefinition[] | undefined {
  if (!replacement) return replacement;
  const ids = new Map<string, string[]>();
  for (const meaning of saved ?? []) {
    if (!meaning.id) continue;
    const key = meaningKey(meaning);
    ids.set(key, [...(ids.get(key) ?? []), meaning.id]);
  }
  return replacement.map(({ id: _draftId, ...meaning }) => {
    void _draftId;
    const id = ids.get(meaningKey(meaning))?.shift();
    return id ? { ...meaning, id } : meaning;
  });
}

/**
 * The note and picture of a looked-up result, as the server accepts them. An AI result can carry
 * an empty or over-long note, and one bad field would refuse the whole word.
 */
export function savableExtras(result: { comment?: string | null; imageUrl?: string | null }): {
  comment?: string;
  imageUrl?: string;
} {
  const comment = result.comment?.trim().slice(0, FIELD_LIMITS.COMMENT_MAX);
  const imageUrl = result.imageUrl?.trim();
  return {
    comment: comment || undefined,
    imageUrl:
      imageUrl && /^https?:\/\//.test(imageUrl) && imageUrl.length <= FIELD_LIMITS.IMAGE_URL_MAX ? imageUrl : undefined,
  };
}

/** Accents count, but not how they are encoded: "é" can be one character or two. */
export function isSameWord(a: string, b: string): boolean {
  const key = (text: string) => text.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  return key(a) === key(b);
}
