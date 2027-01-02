import { Icon, List } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { ReactElement } from "react";
import { validateAppIsInstalled } from "./actions";
import { EdgeListItems, ErrorEmptyView, NotInstalledError } from "./components";
import EdgeProfileDropDown from "./components/EdgeProfileDropdown";
import { DEFAULT_PROFILE_ID } from "./constants";
import { ClosedTabEntry } from "./types/interfaces";
import { getCurrentProfileCacheKey } from "./utils/appUtils";
import { geNotInstalledMessage } from "./utils/messageUtils";
import { readRecentlyClosedTabs } from "./utils/snss";

async function fetchRecentlyClosed(profile: string): Promise<ClosedTabEntry[]> {
  await validateAppIsInstalled();
  return readRecentlyClosedTabs(profile);
}

export default function Command(): ReactElement {
  const [profile] = useCachedState<string>(getCurrentProfileCacheKey(), DEFAULT_PROFILE_ID);
  const { data: items = [], isLoading, error, revalidate } = usePromise(fetchRecentlyClosed, [profile]);

  if (error?.message === geNotInstalledMessage()) {
    return <NotInstalledError />;
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search recently closed Edge tabs..."
      searchBarAccessory={<EdgeProfileDropDown />}
    >
      {error ? (
        <ErrorEmptyView title="Couldn't Load Recently Closed Tabs" error={error} onRetry={revalidate} />
      ) : !isLoading && items.length === 0 ? (
        <List.EmptyView
          icon={Icon.Clock}
          title="No Recently Closed Tabs"
          description="Closed tabs from your Edge sessions for this profile will appear here."
        />
      ) : (
        items.map((item) => (
          <EdgeListItems.TabHistory
            key={item.id}
            profile={item.profile}
            entry={{
              id: item.id,
              url: item.url,
              title: item.title,
              lastVisited: item.closedAt ?? "",
            }}
            accessories={item.closedAt ? [{ date: item.closedAt }] : undefined}
          />
        ))
      )}
    </List>
  );
}
