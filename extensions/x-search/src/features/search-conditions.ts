import { type LanguageCode } from "./languages";

export const FILTER_MODES = ["include", "only", "exclude"] as const;

export type FilterMode = (typeof FILTER_MODES)[number];

export function isFilterMode(value: unknown): value is FilterMode {
  return FILTER_MODES.some((mode) => mode === value);
}

/** Returns "include", the default filter mode, for any value that is not a filter mode. */
export function parseFilterMode(value: unknown): FilterMode {
  return isFilterMode(value) ? value : "include";
}

/** What a post must meet to be found. Each search condition writes one query part. */
export type SearchConditions = {
  allWords: string[];
  exactPhrase: string;
  anyWords: string[];
  noneWords: string[];
  hashtags: string[];
  language: LanguageCode | null;
  fromAccounts: string[];
  toAccounts: string[];
  mentionedAccounts: string[];
  replies: FilterMode;
  links: FilterMode;
  minReplies: number | null;
  minLikes: number | null;
  minReposts: number | null;
  /** A local calendar day. Its time of day is ignored. */
  fromDate: Date | null;
  /** A local calendar day, included. Its time of day is ignored. */
  toDate: Date | null;
};
