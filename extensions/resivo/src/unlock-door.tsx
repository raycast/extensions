import { Action, ActionPanel, Icon, List } from "@raycast/api";

import { setMode, unlock, useDoors } from "./resivoClient";
import { getDoorMode, getDoorModeTitle } from "./utils/doorMode";

export default function Command() {
  const { data: doors, isLoading, revalidate } = useDoors();

  return (
    <List isLoading={isLoading}>
      <List.Section title="Doors">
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
                  <Action onAction={() => unlock(door)} title={`Unlock ${door.displayName}`} />
                  {mode === "regular" ? (
                    <Action
                      onAction={() => setMode(door, "permanentlyUnlocked", revalidate)}
                      title="Activate Permanent Open Mode"
                    />
                  ) : (
                    <Action onAction={() => setMode(door, "regular", revalidate)} title="Activate Normal Mode" />
                  )}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
