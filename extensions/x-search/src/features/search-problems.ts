import { isCalendarDayAfter } from "./calendar-day";
import { type SearchConditions } from "./search-conditions";

export type MinimumCountField = "minReplies" | "minLikes" | "minReposts";

export type CalendarDayField = "fromDate" | "toDate";

export type FilterField = "replies" | "links";

/** Something that keeps a search from being built. Copy for each kind lives in failure-messages.ts. */
export type SearchProblem =
  | { kind: "fromDateAfterToDate" }
  | { kind: "notWholeNumber"; field: MinimumCountField }
  | { kind: "notCalendarDay"; field: CalendarDayField }
  | { kind: "notPickableCalendarDay"; field: CalendarDayField }
  | { kind: "unknownLanguage" }
  | { kind: "unknownFilterMode"; field: FilterField }
  | { kind: "unknownResultsTab" }
  | { kind: "unknownSearchDestination" };

/** Lists the search problems that involve more than one search condition. */
export function findProblemsInSearchConditions({ fromDate, toDate }: SearchConditions): SearchProblem[] {
  const problems: SearchProblem[] = [];
  if (fromDate !== null && toDate !== null && isCalendarDayAfter(fromDate, toDate)) {
    problems.push({ kind: "fromDateAfterToDate" });
  }
  return problems;
}
