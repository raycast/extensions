import { Icon, List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { ReactElement, useCallback, useEffect, useState } from "react";
import { validateAppIsInstalled } from "./actions";
import { EdgeListItems, NotInstalledError, UnknownError } from "./components";
import EdgeProfileDropDown from "./components/EdgeProfileDropdown";
import { DEFAULT_PROFILE_ID } from "./constants";
import { ClosedTabEntry } from "./types/interfaces";
import { getCurrentProfileCacheKey } from "./utils/appUtils";
import { geNotInstalledMessage } from "./utils/messageUtils";
import { readRecentlyClosedTabs } from "./utils/snss";

export default function Command(): ReactElement {
  const [profile] = useCachedState<string>(getCurrentProfileCacheKey(), DEFAULT_PROFILE_ID);
  const [selectedProfile, setSelectedProfile] = useState<string>(profile);
  const [items, setItems] = useState<ClosedTabEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorView, setErrorView] = useState<React.ReactNode>();

  const handleProfileChange = useCallback((profileId: string) => {
    setSelectedProfile(profileId);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);

    validateAppIsInstalled()
      .then(() => {
        if (cancelled) return;
        setItems(readRecentlyClosedTabs(selectedProfile));
        setErrorView(undefined);
        setIsLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof Error && error.message === geNotInstalledMessage()) {
          setErrorView(<NotInstalledError />);
        } else {
          console.error(error);
          setErrorView(<UnknownError />);
        }
        setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedProfile]);

  if (errorView) {
    return errorView as ReactElement;
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search recently closed Edge tabs..."
      searchBarAccessory={<EdgeProfileDropDown onProfileSelected={handleProfileChange} />}
    >
      {!isLoading && items.length === 0 ? (
        <List.EmptyView
          icon={Icon.Clock}
          title="No Recently Closed Tabs"
          description="Closed tabs from your Edge sessions will appear here."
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
