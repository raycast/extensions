import { buildPickableDateRange, isCalendarDayAfter, parseCalendarDay, type PickableDateRange } from "./calendar-day";
import { ANY_LANGUAGE, isLanguageCode, parseLanguageCode } from "./languages";
import { isFilterMode, parseFilterMode, type FilterMode, type SearchConditions } from "./search-conditions";
import { isSearchDestination, type SearchDestination } from "./search-destination";
import { isResultsTab, type ResultsTab } from "./search-link";
import { type CalendarDayField, type FilterField, type MinimumCountField, type SearchProblem } from "./search-problems";
import { splitSpaceOrCommaItems, splitWords } from "./word-lists";

/** What Raycast AI asks X Search to build a search link for. Every field is optional. */
export type SearchLinkRequest = {
  /** Words every post must contain, one word per item. Write "OR" as its own item to match either neighbor. */
  allWords?: string[];
  /** One phrase posts must contain word for word, without quotation marks. */
  exactPhrase?: string;
  /** Words of which a post must contain at least one, one word per item. */
  anyWords?: string[];
  /** Words posts must not contain, one word per item, without a leading minus. */
  noneWords?: string[];
  /** Hashtags posts must contain at least one of, without the leading #. */
  hashtags?: string[];
  /** Leave it out unless the request names a language for the posts, such as "Spanish posts" or "in French"; leaving it out searches posts in every language. When it does, the two-letter ISO 639-1 code, such as "es" or "fr". The language the request is written in does not count. */
  requestedLanguage?: string;
  /** Account names that sent the posts, without a leading @ sign. A post from any of them matches. */
  fromAccounts?: string[];
  /** Account names the posts reply to, without a leading @ sign. */
  toAccounts?: string[];
  /** Account names the posts mention, without a leading @ sign. Leave it empty unless the request writes an @ sign before the name or calls it an account. Put topics and product names in allWords: "posts mentioning Tailwind CSS" → allWords ["Tailwind", "CSS"]. */
  mentionedAccounts?: string[];
  /** "include" keeps replies with other posts, "only" keeps only replies, "exclude" keeps only original posts. Defaults to "include". */
  replies?: FilterMode;
  /** "include" keeps posts with links with other posts, "only" keeps only posts with links, "exclude" leaves them out. Defaults to "include". */
  links?: FilterMode;
  /** The minimum number of replies, a whole number. */
  minReplies?: number;
  /** The minimum number of likes, a whole number. */
  minLikes?: number;
  /** The minimum number of reposts, a whole number. */
  minReposts?: number;
  /** The first calendar day of posts, in YYYY-MM-DD format. Turn relative dates such as "last week" into calendar days using today's date. */
  fromDate?: string;
  /** The last calendar day of posts, included, in YYYY-MM-DD format. */
  toDate?: string;
  /** Leave it out unless the request names a results tab; the extension user's preferred tab is used then. When it does: "latest", "newest", or "most recent" → "latest"; "top", "popular", or "best" → "top"; "people" or "the People tab" → "people"; "photos", "videos", or "media" → "media"; "lists" → "lists". */
  requestedResultsTab?: ResultsTab;
  /** Leave it out unless the request says where the search goes; the search link then opens in the extension user's preferred browser.
   * "advanced-search": "set up an advanced search", "let me edit it", "open it in Advanced Search".
   * "link-in-reply", only when the request asks for the link in the reply instead of opening the search; asking for a search link is not enough: "link inline", "link in chat", "show in reply", "just the link", "don't open it", "do not open". */
  requestedDestination?: SearchDestination;
};

const FILTER_FIELDS: readonly FilterField[] = ["replies", "links"];
const MINIMUM_COUNT_FIELDS: readonly MinimumCountField[] = ["minReplies", "minLikes", "minReposts"];
const CALENDAR_DAY_FIELDS: readonly CalendarDayField[] = ["fromDate", "toDate"];

/**
 * Lists every value X cannot search, in field order. The input schema limits the unions,
 * but Raycast AI's arguments are runtime input, so each value is checked again.
 * A field sent as null counts as missing, as in the converter.
 * Advanced Search also rejects a calendar day its date fields cannot pick.
 */
export function findProblemsInSearchLinkRequest(request: SearchLinkRequest): SearchProblem[] {
  const pickableDateRange = request.requestedDestination === "advanced-search" ? buildPickableDateRange() : null;
  const problems = [
    findUnknownLanguage(request.requestedLanguage),
    ...FILTER_FIELDS.map((field) => findUnknownFilterMode(request[field], field)),
    ...MINIMUM_COUNT_FIELDS.map((field) => findNotWholeNumber(request[field], field)),
    ...CALENDAR_DAY_FIELDS.map((field) => findCalendarDayProblem(request[field], field, pickableDateRange)),
    findUnknownResultsTab(request.requestedResultsTab),
    findUnknownSearchDestination(request.requestedDestination),
  ];
  return problems.filter((problem) => problem !== null);
}

function findUnknownLanguage(language: unknown): SearchProblem | null {
  if (isMissing(language) || language === ANY_LANGUAGE || isLanguageCode(language)) return null;
  return { kind: "unknownLanguage" };
}

function findUnknownFilterMode(mode: unknown, field: FilterField): SearchProblem | null {
  if (isMissing(mode) || isFilterMode(mode)) return null;
  return { kind: "unknownFilterMode", field };
}

function findNotWholeNumber(count: unknown, field: MinimumCountField): SearchProblem | null {
  if (isMissing(count) || isWholeNumber(count)) return null;
  return { kind: "notWholeNumber", field };
}

function findCalendarDayProblem(
  day: unknown,
  field: CalendarDayField,
  pickableDateRange: PickableDateRange | null,
): SearchProblem | null {
  if (isMissing(day)) return null;
  const calendarDay = parseRequestDay(day);
  if (calendarDay === null) return { kind: "notCalendarDay", field };
  if (pickableDateRange === null) return null;
  const isBeforeFirstPickableDay = isCalendarDayAfter(pickableDateRange.min, calendarDay);
  const isAfterLastPickableDay = isCalendarDayAfter(calendarDay, pickableDateRange.max);
  if (isBeforeFirstPickableDay || isAfterLastPickableDay) return { kind: "notPickableCalendarDay", field };
  return null;
}

function findUnknownResultsTab(resultsTab: unknown): SearchProblem | null {
  if (isMissing(resultsTab) || isResultsTab(resultsTab)) return null;
  return { kind: "unknownResultsTab" };
}

function findUnknownSearchDestination(searchDestination: SearchDestination | undefined): SearchProblem | null {
  if (isMissing(searchDestination) || isSearchDestination(searchDestination)) return null;
  return { kind: "unknownSearchDestination" };
}

/**
 * Never fails on runtime input: a missing or null field gets the form's default,
 * and a value X cannot search, or of the wrong type, becomes no search condition.
 */
export function convertRequestToSearchConditions(request: SearchLinkRequest): SearchConditions {
  return {
    allWords: splitRequestList(request.allWords, splitWords),
    exactPhrase: typeof request.exactPhrase === "string" ? request.exactPhrase : "",
    anyWords: splitRequestList(request.anyWords, splitWords),
    noneWords: splitRequestList(request.noneWords, splitWords),
    hashtags: splitRequestList(request.hashtags, splitSpaceOrCommaItems),
    language: parseLanguageCode(request.requestedLanguage),
    fromAccounts: splitRequestList(request.fromAccounts, splitSpaceOrCommaItems),
    toAccounts: splitRequestList(request.toAccounts, splitSpaceOrCommaItems),
    mentionedAccounts: splitRequestList(request.mentionedAccounts, splitSpaceOrCommaItems),
    replies: parseFilterMode(request.replies),
    links: parseFilterMode(request.links),
    minReplies: parseRequestCount(request.minReplies),
    minLikes: parseRequestCount(request.minLikes),
    minReposts: parseRequestCount(request.minReposts),
    fromDate: parseRequestDay(request.fromDate),
    toDate: parseRequestDay(request.toDate),
  };
}

/**
 * Splits each string item again, because Raycast AI can put several words or accounts in one item.
 * A single string is split too, and items that are not strings are dropped.
 */
function splitRequestList(list: unknown, splitItem: (item: string) => string[]): string[] {
  if (typeof list === "string") return splitItem(list);
  if (!Array.isArray(list)) return [];
  return list.filter((item) => typeof item === "string").flatMap(splitItem);
}

function isMissing(value: unknown): value is undefined | null {
  return value === undefined || value === null;
}

function isWholeNumber(count: unknown): count is number {
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0;
}

function parseRequestCount(count: unknown): number | null {
  return isWholeNumber(count) ? count : null;
}

function parseRequestDay(day: unknown): Date | null {
  return typeof day === "string" ? parseCalendarDay(day) : null;
}
