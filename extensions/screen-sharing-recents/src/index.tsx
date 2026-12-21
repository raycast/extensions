import { ActionPanel, Action, Icon, Keyboard, List, LocalStorage, showToast, Toast } from "@raycast/api";
import { useState, useEffect, useCallback, ReactNode } from "react";
import os from "os";
import fs from "fs";
import path from "path";
import plist from "plist";
import { arrangeHosts, emptyPreferences, Host, pin, Preferences, remove, swapPinned, unpin } from "./hosts";

const RECENTS_LIST_PATH = path.join(
  os.homedir(),
  "/Library/Containers/com.apple.ScreenSharing/Data/Library/Application Support/Screen Sharing"
);
const RECENTS_LIST_PATH_SONOMA = path.join(
  os.homedir(),
  "/Library/Containers/com.apple.ScreenSharing/Data/Library/Application Support/Screen Sharing Hosts"
);

export default function Command() {
  const { state } = useHosts();
  const { preferences, isLoadingPreferences, updatePreferences } = usePreferences();
  const [searchText, setSearchText] = useState("");

  const { pinned, others } = isLoadingPreferences
    ? { pinned: [], others: [] }
    : arrangeHosts(state.results, preferences, searchText);

  const restoreAction = preferences.removed.length > 0 && (
    <Action
      title="Restore Removed Hosts"
      icon={Icon.ArrowCounterClockwise}
      onAction={() => updatePreferences({ ...preferences, removed: [] })}
    />
  );

  return (
    <List
      isLoading={state.isLoading || isLoadingPreferences}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search recent screen shares..."
    >
      <List.EmptyView title="No Hosts Found" actions={<ActionPanel>{restoreAction}</ActionPanel>} />
      <List.Section title="Pinned" subtitle={pinned.length + ""}>
        {pinned.map((host, index) => (
          <SearchListItem key={host.path} searchResult={host}>
            <Action
              title="Unpin Host"
              icon={Icon.PinDisabled}
              shortcut={Keyboard.Shortcut.Common.Pin}
              onAction={() => updatePreferences(unpin(preferences, host.path))}
            />
            {index > 0 && (
              <Action
                title="Move up in Pinned"
                icon={Icon.ArrowUp}
                shortcut={Keyboard.Shortcut.Common.MoveUp}
                onAction={() => updatePreferences(swapPinned(preferences, host.path, pinned[index - 1].path))}
              />
            )}
            {index < pinned.length - 1 && (
              <Action
                title="Move Down in Pinned"
                icon={Icon.ArrowDown}
                shortcut={Keyboard.Shortcut.Common.MoveDown}
                onAction={() => updatePreferences(swapPinned(preferences, host.path, pinned[index + 1].path))}
              />
            )}
            <Action
              title="Remove from List"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={() => updatePreferences(remove(preferences, host.path))}
            />
            {restoreAction}
          </SearchListItem>
        ))}
      </List.Section>
      <List.Section title="Results" subtitle={others.length + ""}>
        {others.map((host) => (
          <SearchListItem key={host.path} searchResult={host}>
            <Action
              title="Pin Host"
              icon={Icon.Pin}
              shortcut={Keyboard.Shortcut.Common.Pin}
              onAction={() => updatePreferences(pin(preferences, host.path))}
            />
            <Action
              title="Remove from List"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={() => updatePreferences(remove(preferences, host.path))}
            />
            {restoreAction}
          </SearchListItem>
        ))}
      </List.Section>
    </List>
  );
}

function SearchListItem({ searchResult, children }: { searchResult: Host; children: ReactNode }) {
  return (
    <List.Item
      title={searchResult.name}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.Open title="Open Screen Sharing" target={searchResult.path} application="com.apple.ScreenSharing" />
          </ActionPanel.Section>
          <ActionPanel.Section>{children}</ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

const PREFERENCES_KEY = "host-preferences";

function usePreferences() {
  const [preferences, setPreferences] = useState<Preferences>(emptyPreferences);
  const [isLoadingPreferences, setIsLoading] = useState(true);

  useEffect(() => {
    LocalStorage.getItem<string>(PREFERENCES_KEY)
      .then((stored) => stored && setPreferences({ ...emptyPreferences, ...JSON.parse(stored) }))
      .catch((error) => console.error("could not read pinned hosts", error))
      .finally(() => setIsLoading(false));
  }, []);

  const updatePreferences = useCallback(async (next: Preferences) => {
    setPreferences(next);
    await LocalStorage.setItem(PREFERENCES_KEY, JSON.stringify(next));
  }, []);

  return { preferences, isLoadingPreferences, updatePreferences };
}

function useHosts() {
  const [state, setState] = useState<SearchState>({ results: [], isLoading: true });

  const load = useCallback(
    async function load() {
      setState((oldState) => ({
        ...oldState,
        isLoading: true,
      }));

      try {
        const results = await getLocations();
        setState((oldState) => ({
          ...oldState,
          results: results,
          isLoading: false,
        }));
      } catch (error) {
        setState((oldState) => ({
          ...oldState,
          isLoading: false,
        }));

        console.error("search error", error);

        if ((error as Error).message?.includes("no such file")) {
          showToast({
            style: Toast.Style.Failure,
            title: "Could not perform search",
            message: "Path to screen sharing not found",
          });
        } else {
          showToast({ style: Toast.Style.Failure, title: "Could not perform search", message: String(error) });
        }
      }
    },
    [setState]
  );

  useEffect(() => {
    load();
  }, []);

  return { state };
}

let locationsCache: Host[];

async function getLocations() {
  if (locationsCache) {
    return locationsCache;
  }
  const hosts: Host[] = [];

  try {
    const files = await fs.promises.readdir(RECENTS_LIST_PATH);

    files
      .filter((file) => file.endsWith(".vncloc"))
      .forEach((file) => {
        hosts.push({
          name: file.slice(0, file.lastIndexOf(".")),
          path: path.join(RECENTS_LIST_PATH, file),
        });
      });
  } catch (error) {
    console.warn("No pre-sonoma locations found");
  }

  try {
    const files = await fs.promises.readdir(RECENTS_LIST_PATH_SONOMA);
    const plistFiles = files.filter((file) => file.endsWith(".plist"));

    for (const file of plistFiles) {
      try {
        const plistPath = path.join(RECENTS_LIST_PATH_SONOMA, file);
        const plistContent = await fs.promises.readFile(plistPath, "utf-8");
        const data = plist.parse(plistContent);
        if (data) {
          Object.keys(data).forEach((key) => hosts.push({ name: key, path: key }));
        }
      } catch (error) {
        console.error("error parsing plist", error);
      }
    }
  } catch (error) {
    console.warn("No sonoma locations found");
  }

  if (hosts.length === 0) {
    console.error("no hosts found");
    return [];
  }

  locationsCache = Array.from(hosts);

  return locationsCache;
}

interface SearchState {
  results: Host[];
  isLoading: boolean;
}
