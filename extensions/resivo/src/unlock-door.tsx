import { Action, ActionPanel, Icon, List } from "@raycast/api";

import { LoadErrorView } from "./components/LoadErrorView";
import { SiteDropdown } from "./components/SiteDropdown";
import { SitePicker } from "./components/SitePicker";
import { setMode, unlock, useDoors, useSites } from "./resivoClient";
import { getDoorMode, getDoorModeTitle } from "./utils/doorMode";

export default function Command() {
  const { clientId, sites, activeSite, selectSite, ...siteState } = useSites();
  const { data: doors, ...doorState } = useDoors(clientId, activeSite?.id);
  const { error, revalidate } = activeSite ? doorState : siteState;
  const isLoading = siteState.isLoading || doorState.isLoading;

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
      {error && !isLoading && !doors?.length ? (
        <LoadErrorView title="Failed to load doors" error={error} onRetry={revalidate} />
      ) : !activeSite ? (
        <SitePicker sites={sites} onSelect={selectSite} />
      ) : (
        <List.Section title="Doors" subtitle={activeSite.displayName}>
          {doors?.map((door) => {
            const mode = getDoorMode(door);

            return (
              <List.Item
                key={door.id}
                icon={Icon.LockUnlocked}
                title={door.displayName}
                subtitle={{ value: getDoorModeTitle(mode), tooltip: "Mode" }}
                accessories={
                  door.connectedDeviceData?.availability === "offline"
                    ? [{ text: "Offline", icon: Icon.WifiDisabled }]
                    : []
                }
                actions={
                  <ActionPanel>
                    <Action onAction={() => unlock(door, activeSite)} title={`Unlock ${door.displayName}`} />
                    {mode === "regular" ? (
                      <Action
                        onAction={() => setMode(door, activeSite, "permanentlyUnlocked", revalidate)}
                        title="Activate Permanent Open Mode"
                      />
                    ) : (
                      <Action
                        onAction={() => setMode(door, activeSite, "regular", revalidate)}
                        title="Activate Normal Mode"
                      />
                    )}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
