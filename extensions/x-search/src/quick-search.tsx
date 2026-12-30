import { showHUD, showToast, Toast, type LaunchProps } from "@raycast/api";
import { NOTHING_TO_SEARCH, SEARCH_LINK_DID_NOT_OPEN } from "./features/failure-messages";
import { resolveQuickSearchQuery } from "./features/quick-search-query";
import { buildSearch } from "./features/search-link";
import { openSearchLinkAndCloseMainWindow } from "./lib/open-search-link";
import { readPreferredTab } from "./lib/preferences";

export default async function QuickSearchCommand(props: LaunchProps<{ arguments: Arguments.QuickSearch }>) {
  const searchQuery = resolveQuickSearchQuery(props.fallbackText, props.arguments.query);
  const builtSearch = buildSearch(searchQuery, readPreferredTab());
  if (builtSearch === null) {
    await showToast({ style: Toast.Style.Failure, title: NOTHING_TO_SEARCH });
    return;
  }
  const hasOpened = await openSearchLinkAndCloseMainWindow(builtSearch.searchLink);
  if (!hasOpened) {
    await showHUD(SEARCH_LINK_DID_NOT_OPEN);
  }
}
