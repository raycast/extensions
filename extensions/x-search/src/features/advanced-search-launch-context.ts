import {
  convertSearchConditionsToAdvancedSearchValues,
  restoreAdvancedSearchValues,
  type AdvancedSearchDraft,
  type AdvancedSearchValues,
} from "./search-form";
import { isResultsTab, type PreferredTab, type ResultsTab } from "./search-link";
import { convertRequestToSearchConditions, type SearchLinkRequest } from "./search-link-request";

/** What the AI tool passes when it opens Advanced Search. */
export type AdvancedSearchLaunchContext = {
  searchLinkRequest: SearchLinkRequest;
};

/**
 * Returns null when the launch context holds no search link request.
 * Search conditions need no more checks, because convertRequestToSearchConditions never fails on runtime input.
 * chooseAdvancedSearchResultsTab checks requestedResultsTab with isResultsTab.
 */
function findSearchLinkRequestInLaunchContext(launchContext: unknown): SearchLinkRequest | null {
  if (!isRecord(launchContext)) return null;
  const { searchLinkRequest } = launchContext;
  return isRecord(searchLinkRequest) ? searchLinkRequest : null;
}

/**
 * The draft wins over the launch context: Raycast passes a draft only when the extension user opens it,
 * and it holds their edits to any search link request the form started from.
 */
export function chooseInitialAdvancedSearchValues(
  launchContext: unknown,
  draft: AdvancedSearchDraft | undefined,
): AdvancedSearchValues {
  if (draft !== undefined) return restoreAdvancedSearchValues(draft);
  const searchLinkRequest = findSearchLinkRequestInLaunchContext(launchContext);
  if (searchLinkRequest === null) return restoreAdvancedSearchValues();
  return convertSearchConditionsToAdvancedSearchValues(convertRequestToSearchConditions(searchLinkRequest));
}

/**
 * A draft has no results tab, so a valid one in the launch context still applies when the draft is open.
 * A draft alone, an ordinary launch, or a missing or invalid results tab uses the preferred tab.
 */
export function chooseAdvancedSearchResultsTab(launchContext: unknown, preferredTab: PreferredTab): ResultsTab {
  const requestedResultsTab = findSearchLinkRequestInLaunchContext(launchContext)?.requestedResultsTab;
  if (isResultsTab(requestedResultsTab)) return requestedResultsTab;
  return preferredTab;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
