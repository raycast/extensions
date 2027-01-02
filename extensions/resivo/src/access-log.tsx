import { Action, ActionPanel, Icon, List } from "@raycast/api";

import { useMemo } from "react";
import { AccessLogDetails } from "./components/AccessLogDetails";
import { LoadErrorView } from "./components/LoadErrorView";
import { SiteDropdown } from "./components/SiteDropdown";
import { SitePicker } from "./components/SitePicker";
import { useAccessLogs, useSites } from "./resivoClient";
import { groupByDoor } from "./utils/accesslogData";

export default function Command() {
  const { clientId, sites, activeSite, selectSite, ...siteState } = useSites();
  const { data, ...logState } = useAccessLogs(clientId, activeSite?.id);
  const { error, revalidate } = activeSite ? logState : siteState;
  const isLoading = siteState.isLoading || logState.isLoading;

  const doors = useMemo(() => groupByDoor(data ?? []), [data]);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={sites.length > 0 && !activeSite ? "Search sites..." : "Search doors..."}
      searchBarAccessory={
        activeSite && sites.length > 1 ? (
          <SiteDropdown sites={sites} activeSite={activeSite} onChange={selectSite} />
        ) : undefined
      }
    >
      {error && !isLoading && !data?.length ? (
        <LoadErrorView title="Failed to load access logs" error={error} onRetry={revalidate} />
      ) : !activeSite ? (
        <SitePicker sites={sites} onSelect={selectSite} />
      ) : (
        <List.Section title="Doors" subtitle={activeSite.displayName}>
          {doors.map((door) => (
            <List.Item
              key={door.deviceId}
              icon={Icon.ArrowRightCircle}
              title={door.deviceName}
              subtitle={`${door.items.length} items`}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Show Details"
                    target={<AccessLogDetails component={door.deviceName} logItems={door.items} />}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
