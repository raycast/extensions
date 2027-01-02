import {
  Action,
  ActionPanel,
  Icon,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef } from "react";
import { discoverConsoles } from "@oscartbeaumont/airtouch";
import { errorMessage } from "./lib/actions";
import { formatDriverName } from "./lib/format";

export default function Command() {
  const abortable = useRef<AbortController | undefined>(undefined);
  const { data, isLoading, error, revalidate } = useCachedPromise(
    async () =>
      discoverConsoles({
        timeoutMs: 3000,
        signal: abortable.current?.signal,
      }),
    [],
    {
      abortable,
      onError: () => {
        // Shown in the empty/error view with retry and preferences actions.
      },
    },
  );

  const consoles = data ?? [];
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search discovered consoles"
    >
      {consoles.map((console) => (
        <List.Item
          key={`${console.driver}:${console.host}:${console.port}`}
          title={console.name || console.driverName}
          subtitle={`${console.host}:${console.port}`}
          icon={Icon.Globe}
          keywords={[console.driverName, console.host, console.name ?? ""]}
          accessories={[
            {
              tag: formatDriverName(console.driver, console.driverName),
            },
            { text: console.source.toUpperCase() },
          ]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard
                title="Copy Console Address"
                icon={Icon.CopyClipboard}
                content={`${console.host}:${console.port}`}
              />
              <Action.CopyToClipboard
                title="Copy Host"
                icon={Icon.CopyClipboard}
                content={console.host}
              />
              <Action.CopyToClipboard
                title="Copy Console Details"
                icon={Icon.CopyClipboard}
                content={JSON.stringify(console, null, 2)}
              />
              <ActionPanel.Section>
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  onAction={revalidate}
                />
                <Action
                  title="Open Extension Preferences"
                  icon={Icon.Gear}
                  onAction={openExtensionPreferences}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
      {!isLoading && error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Discovery failed"
          description={errorMessage(error)}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : null}
      {!isLoading && !error && consoles.length === 0 ? (
        <List.EmptyView
          icon={Icon.Globe}
          title="No AirTouch consoles found"
          description="Make sure this computer is on the same network as the console. You can also enter the console IP address manually in the extension preferences."
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : null}
    </List>
  );
}
