import { buildPickableDateRange, formatCalendarDay } from "./calendar-day";
import { FILTER_MODES } from "./search-conditions";
import { SEARCH_DESTINATIONS } from "./search-destination";
import { RESULTS_TABS } from "./search-link";
import { type SearchLinkRequest } from "./search-link-request";
import { type SearchProblem } from "./search-problems";

export const NOTHING_TO_SEARCH = "Add something to search";

/** Copy for an empty search query. It tells Raycast AI which search link request fields to fill. Whether to ask the extension user instead is an instruction in ai.yaml. */
export const EMPTY_SEARCH_QUERY =
  "No search condition reached the search query. Put what the request asks to find in fields such as allWords, hashtags, or fromAccounts";

export const SEARCH_LINK_DID_NOT_OPEN = "Could not open the search link";

export const NOT_A_WHOLE_NUMBER = "Use a whole number";

/** The one sentence for each kind of search problem. A new kind without copy fails the build. */
export function describeSearchProblem(problem: SearchProblem): string {
  switch (problem.kind) {
    case "fromDateAfterToDate":
      return "From is after To";
    case "notWholeNumber":
      return NOT_A_WHOLE_NUMBER;
    case "notCalendarDay":
      return "Use a calendar day in YYYY-MM-DD format";
    case "notPickableCalendarDay":
      return `Use a day from ${formatCalendarDay(buildPickableDateRange().min)} through today`;
    case "unknownLanguage":
      return "Use a two-letter ISO 639-1 language code that X supports";
    case "unknownFilterMode":
      return `Use ${joinAsAlternatives(FILTER_MODES)}`;
    case "unknownResultsTab":
      return `Use ${joinAsAlternatives(RESULTS_TABS)}`;
    case "unknownSearchDestination":
      return `Use ${joinAsAlternatives(SEARCH_DESTINATIONS)}`;
  }
}

/** Starts with the search link request field to fix, such as "minLikes: Use a whole number", because Raycast AI sees those names, not form labels. */
export function describeSearchProblemWithField(problem: SearchProblem): string {
  return `${findRequestFieldName(problem)}: ${describeSearchProblem(problem)}`;
}

/** The search link request field that fixes each kind of search problem. A new kind without a field fails the build. */
function findRequestFieldName(problem: SearchProblem): keyof SearchLinkRequest {
  switch (problem.kind) {
    case "fromDateAfterToDate":
      return "fromDate";
    case "notWholeNumber":
    case "notCalendarDay":
    case "notPickableCalendarDay":
    case "unknownFilterMode":
      return problem.field;
    case "unknownLanguage":
      return "requestedLanguage";
    case "unknownResultsTab":
      return "requestedResultsTab";
    case "unknownSearchDestination":
      return "requestedDestination";
  }
}

const ALTERNATIVES_FORMAT = new Intl.ListFormat("en", { type: "disjunction" });

/** Joins values with commas and a final "or", such as "include, only, or exclude". */
function joinAsAlternatives(values: readonly string[]): string {
  return ALTERNATIVES_FORMAT.format(values);
}
