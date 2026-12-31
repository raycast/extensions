import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, useFrecencySorting, useLocalStorage, usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { Computer, DEFAULT_FOLDER, loadComputers } from "./computers";
import { connectTo, openInJump } from "./connect";
import { SIGN_IN_COMMAND, SignedOutError, Status, loadStatuses } from "./status";
import { Protocol, Target, parseTarget } from "./target";

export default function Command() {
  const { serversFolder } = getPreferenceValues<Preferences>();
  const [searchText, setSearchText] = useState("");
  const {
    data: computers,
    isLoading,
    error,
  } = useCachedPromise(loadComputers, [serversFolder || DEFAULT_FOLDER], {
    initialData: [] as Computer[],
    // Handled below, depending on whether there is a cached list to show.
    onError: (error) => console.error(error),
  });
  const {
    value: pinnedIds = [],
    setValue: setPinnedIds,
    isLoading: isLoadingPins,
  } = useLocalStorage<string[]>("pinned", []);
  // Computers not yet opened from Raycast fall back to Jump's own last-connected date.
  const { data: ranked, visitItem } = useFrecencySorting(computers, {
    sortUnvisited: (a, b) =>
      (b.lastConnected?.getTime() ?? 0) - (a.lastConnected?.getTime() ?? 0) || a.name.localeCompare(b.name),
  });

  // With a cached list the empty view, which explains the failure, never shows.
  const hasComputers = computers.length > 0;
  useEffect(() => {
    if (error && hasComputers) showFailureToast(error, { title: "Could not refresh computers" });
  }, [error, hasComputers]);

  // Only computers running Jump Desktop Connect have a status.
  const hasDevices = computers.some((computer) => computer.deviceId);
  // Not cached: an old status is worse than none.
  const {
    data: statuses,
    isLoading: isLoadingStatuses,
    error: statusError,
    revalidate: refreshStatuses,
  } = usePromise(loadStatuses, [], {
    execute: hasDevices,
    onError: async (error) => {
      // Status is optional, so being signed out only adds an action instead of a toast on every launch.
      if (error instanceof SignedOutError) return;
      await showFailureToast(error, { title: "Could not get online status" });
    },
  });
  const isSignedOut = statusError instanceof SignedOutError;

  const pinned = ranked.filter((computer) => pinnedIds.includes(computer.id));
  const others = ranked.filter((computer) => !pinnedIds.includes(computer.id));
  const target = parseTarget(searchText);

  function renderItem(computer: Computer) {
    const isPinned = pinnedIds.includes(computer.id);
    const status = computer.deviceId ? statuses?.[computer.deviceId] : undefined;
    return (
      <List.Item
        key={computer.id}
        icon={Icon.Monitor}
        title={computer.name}
        subtitle={computer.host}
        keywords={[computer.host, computer.protocol, ...computer.tags].filter((keyword) => keyword !== undefined)}
        accessories={[
          ...computer.tags.map((tag) => ({ tag })),
          ...(computer.lastConnected
            ? [{ date: computer.lastConnected, tooltip: `Last connected: ${computer.lastConnected.toLocaleString()}` }]
            : []),
          ...(computer.protocol ? [{ tag: computer.protocol }] : []),
          ...(status ? [statusAccessory(status)] : []),
        ]}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <Action
                title="Connect"
                icon={Icon.Monitor}
                onAction={() => openInJump(computer.path, computer.name, () => visitItem(computer))}
              />
              <Action
                title={isPinned ? "Unpin Computer" : "Pin Computer"}
                icon={isPinned ? Icon.PinDisabled : Icon.Pin}
                shortcut={Keyboard.Shortcut.Common.Pin}
                onAction={() =>
                  setPinnedIds(isPinned ? pinnedIds.filter((id) => id !== computer.id) : [...pinnedIds, computer.id])
                }
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              {computer.host && (
                <Action.CopyToClipboard
                  title="Copy Host"
                  content={computer.host}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              )}
              <Action.CreateQuicklink
                title="Create Quicklink"
                quicklink={{ name: computer.name, link: computer.path }}
              />
              <Action.ShowInFinder path={computer.path} />
              {(statuses || statusError) && (
                <Action
                  title="Refresh Online Status"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={refreshStatuses}
                />
              )}
              {isSignedOut && (
                <Action.CopyToClipboard title="Copy Jump CLI Sign-In Command" content={SIGN_IN_COMMAND} />
              )}
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={isLoading || isLoadingPins || (hasDevices && isLoadingStatuses)}
      // Keeps saved computers above the typed host.
      filtering={{ keepSectionOrder: true }}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search computers or type a host"
    >
      <EmptyView target={target} error={error} />
      <List.Section title="Pinned">{pinned.map(renderItem)}</List.Section>
      <List.Section title="Computers">{others.map(renderItem)}</List.Section>
      {target && (
        <List.Section title="Not Saved">
          <List.Item
            id="typed-host"
            icon={Icon.Globe}
            title={`Connect to ${target.host}`}
            // Raycast filters this item too, so it has to match whatever was typed.
            keywords={[searchText, searchText.trim()]}
            actions={<ConnectActions target={target} />}
          />
        </List.Section>
      )}
    </List>
  );
}

function statusAccessory({ online, lastSeen }: Status): List.Item.Accessory {
  if (online) return { icon: { source: Icon.CircleFilled, tintColor: Color.Green }, tooltip: "Online" };
  return {
    icon: { source: Icon.Circle, tintColor: Color.SecondaryText },
    tooltip: lastSeen ? `Offline, last seen ${lastSeen.toLocaleString()}` : "Offline",
  };
}

function ConnectActions({ target }: { target: Target }) {
  const protocols: Protocol[] = target.protocol ? [target.protocol] : ["rdp", "vnc"];
  return (
    <ActionPanel>
      {protocols.map((protocol) => (
        <Action
          key={protocol}
          title={`Connect with ${protocol.toUpperCase()}`}
          icon={Icon.Globe}
          onAction={() => connectTo({ ...target, protocol })}
        />
      ))}
    </ActionPanel>
  );
}

/** Shown when nothing matches. Also offers the typed host, in case Raycast filters out its list item. */
function EmptyView({ target, error }: { target?: Target; error?: Error }) {
  if (target) {
    return (
      <List.EmptyView
        icon={Icon.Globe}
        title={`Connect to ${target.host}`}
        description={target.protocol ? undefined : "Return for RDP, ⌘ Return for VNC"}
        actions={<ConnectActions target={target} />}
      />
    );
  }

  return (
    <List.EmptyView
      icon={error ? Icon.Warning : Icon.Monitor}
      title={error ? "Could Not Read Computers" : "No Computers Found"}
      description={
        error
          ? `${error.message}\nCheck the folder in preferences and Raycast's access to it in System Settings.`
          : "Add a computer in Jump Desktop, or type a host to connect."
      }
      actions={
        <ActionPanel>
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
