import { formatCalendarDay, addOneCalendarDay } from "./calendar-day";
import { type LanguageCode } from "./languages";
import { type FilterMode, type SearchConditions } from "./search-conditions";
import { splitSpaceOrCommaItems, splitWords } from "./word-lists";

const LEADING_MINUSES = /^-+/;
const LEADING_HASH_MARKS = /^#+/;
const LEADING_AT_SIGNS = /^@+/;

function dropEmptyQueryParts(queryParts: string[]): string[] {
  return queryParts.filter((queryPart) => queryPart !== "");
}

function stripLeading(items: string[], leadingMarks: RegExp): string[] {
  return items.map((item) => item.replace(leadingMarks, "")).filter((item) => item !== "");
}

function writeOrGroup(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  return `(${items.join(" OR ")})`;
}

function writeAllWordsPart(words: string[], hasOtherParts: boolean): string {
  const joinedWords = words.join(" ");
  return hasOtherParts && words.includes("OR") ? `(${joinedWords})` : joinedWords;
}

function writeExactPhrasePart(text: string): string {
  const phrase = text.replace(/"/g, "").trim();
  return phrase === "" ? "" : `"${phrase}"`;
}

function writeAnyWordsPart(words: string[]): string {
  return writeOrGroup(words.filter((word) => word !== "OR"));
}

function writeNoneWordsPart(words: string[]): string {
  return stripLeading(words, LEADING_MINUSES)
    .map((word) => `-${word}`)
    .join(" ");
}

function writeHashtagsPart(hashtags: string[]): string {
  return writeOrGroup(stripLeading(hashtags, LEADING_HASH_MARKS).map((tag) => `#${tag}`));
}

function writeAccountsPart(accounts: string[], writeAccount: (account: string) => string): string {
  return writeOrGroup(stripLeading(accounts, LEADING_AT_SIGNS).map(writeAccount));
}

function isPositiveWholeNumber(count: number | null): count is number {
  return count !== null && Number.isSafeInteger(count) && count > 0;
}

function writeMinimumCountPart(operator: string, minimumCount: number | null): string {
  if (!isPositiveWholeNumber(minimumCount)) return "";
  return `${operator}:${minimumCount}`;
}

function writeLanguagePart(language: LanguageCode | null): string {
  if (language === null) return "";
  return `lang:${language}`;
}

function writeSincePart(fromDate: Date | null): string {
  if (fromDate === null) return "";
  return `since:${formatCalendarDay(fromDate)}`;
}

/** X leaves out the until: day, so the day after To keeps posts from To itself. */
function writeUntilPart(toDate: Date | null): string {
  if (toDate === null) return "";
  return `until:${formatCalendarDay(addOneCalendarDay(toDate))}`;
}

function writeFilterPart(name: string, mode: FilterMode): string {
  if (mode === "only") return `filter:${name}`;
  if (mode === "exclude") return `-filter:${name}`;
  return "";
}

export function writeSearchQuery(conditions: SearchConditions): string {
  const allWords = conditions.allWords.flatMap(splitWords);
  const anyWords = conditions.anyWords.flatMap(splitWords);
  const noneWords = conditions.noneWords.flatMap(splitWords);
  const hashtags = conditions.hashtags.flatMap(splitSpaceOrCommaItems);
  const fromAccounts = conditions.fromAccounts.flatMap(splitSpaceOrCommaItems);
  const toAccounts = conditions.toAccounts.flatMap(splitSpaceOrCommaItems);
  const mentionedAccounts = conditions.mentionedAccounts.flatMap(splitSpaceOrCommaItems);
  const otherParts = dropEmptyQueryParts([
    writeExactPhrasePart(conditions.exactPhrase),
    writeAnyWordsPart(anyWords),
    writeNoneWordsPart(noneWords),
    writeHashtagsPart(hashtags),
    writeAccountsPart(fromAccounts, (account) => `from:${account}`),
    writeAccountsPart(toAccounts, (account) => `to:${account}`),
    writeAccountsPart(mentionedAccounts, (account) => `@${account}`),
    writeMinimumCountPart("min_replies", conditions.minReplies),
    writeMinimumCountPart("min_faves", conditions.minLikes),
    writeMinimumCountPart("min_retweets", conditions.minReposts),
    writeLanguagePart(conditions.language),
    writeUntilPart(conditions.toDate),
    writeSincePart(conditions.fromDate),
    writeFilterPart("replies", conditions.replies),
    writeFilterPart("links", conditions.links),
  ]);
  return dropEmptyQueryParts([writeAllWordsPart(allWords, otherParts.length > 0), ...otherParts]).join(" ");
}
