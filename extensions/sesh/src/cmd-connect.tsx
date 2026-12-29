import { useEffect, useRef, useState } from "react";

import { Icon, List, Action, ActionPanel, closeMainWindow, clearSearchBar, Keyboard } from "@raycast/api";
import { REFRESH_KEY } from "./env";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { getSessions, connectToSession } from "./sesh";
import { checkSetup, isSetupError, renderSetupEmptyView } from "./setup";
import { openApp } from "./app";
import { getIcon, getWorktreeAccessory, getWorktreeUrl } from "./sessions";
import { WindowList } from "./windows";

const ALIAS_AUTO_CONNECT_DELAY_MS = 150;
const ALIAS_PREFIX = "/";

export default function ConnectCommand() {
  const [isConnecting, setIsConnecting] = useState(false);
  const [searchText, setSearchText] = useState("");
  const connectingRef = useRef(false);
  const autoConnectTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const noCacheRef = useRef(false);

  const { data, isLoading, error, revalidate } = useCachedPromise(
    async () => {
      await checkSetup();
      const noCache = noCacheRef.current;
      noCacheRef.current = false;
      return (await getSessions({ noCache })) ?? [];
    },
    [],
    {
      keepPreviousData: true,
      onError: (error) => {
        if (isSetupError(error)) {
          return;
        }
        showFailureToast(error, { title: "Couldn't get sessions" });
      },
    },
  );
  const sessions = isSetupError(error) ? [] : (data ?? []);
  const aliasQuery = searchText.startsWith(ALIAS_PREFIX)
    ? searchText.slice(ALIAS_PREFIX.length).toLowerCase()
    : undefined;
  const query = aliasQuery ?? searchText.toLowerCase();
  const nameMatch = aliasQuery === undefined && sessions.some((session) => session.Name.toLowerCase() === query);
  const aliasMatch = nameMatch
    ? undefined
    : sessions.find((session) => session.Alias && session.Alias.toLowerCase() === query);
  const aliasPrefixMatches = sessions.filter(
    (session) => session.Alias && session.Alias.toLowerCase().startsWith(query),
  );
  const visibleSessions = aliasQuery !== undefined ? aliasPrefixMatches : aliasMatch ? [aliasMatch] : sessions;
  const autoConnectTarget =
    aliasMatch && aliasPrefixMatches.length === 1 && (aliasQuery !== undefined || aliasMatch.AliasAutoConnect)
      ? aliasMatch.Name
      : undefined;

  useEffect(() => {
    if (!autoConnectTarget) return;
    autoConnectTimerRef.current = setTimeout(() => connect(autoConnectTarget), ALIAS_AUTO_CONNECT_DELAY_MS);
    return () => clearTimeout(autoConnectTimerRef.current);
  }, [autoConnectTarget]);

  async function connect(session: string) {
    clearTimeout(autoConnectTimerRef.current);
    if (connectingRef.current) return;
    connectingRef.current = true;
    try {
      setIsConnecting(true);
      await connectToSession(session);
      await openApp();
      await closeMainWindow();
      await clearSearchBar();
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't connect to session" });
    } finally {
      connectingRef.current = false;
      setIsConnecting(false);
    }
  }

  const refreshAction = (
    <Action
      title="Refresh Sessions"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={() => {
        noCacheRef.current = true;
        revalidate();
      }}
    />
  );

  function renderEmptyView() {
    const setupEmptyView = renderSetupEmptyView(error, refreshAction);
    if (setupEmptyView) {
      return setupEmptyView;
    }
    if (error) {
      return (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't load sessions"
          description={`Press ${REFRESH_KEY} to retry.`}
          actions={<ActionPanel>{refreshAction}</ActionPanel>}
        />
      );
    }
    return (
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="No sessions found"
        description={`Press ${REFRESH_KEY} to refresh.`}
        actions={<ActionPanel>{refreshAction}</ActionPanel>}
      />
    );
  }

  return (
    <List
      key={aliasQuery === undefined ? "search" : "alias"}
      isLoading={isLoading || isConnecting}
      filtering={aliasQuery === undefined}
      searchText={searchText}
      onSearchTextChange={setSearchText}
    >
      {renderEmptyView()}
      {visibleSessions.map((session, index) => {
        const accessories = [];

        if (session.Alias) {
          accessories.push({ tag: session.Alias, tooltip: "Alias" });
        }

        if (session.Worktree) {
          accessories.push(getWorktreeAccessory(session.Worktree));
        }

        if (session.Src === "tmux" && !session.TmuxWindows) {
          accessories.push({
            icon: Icon.AppWindow,
            text: String(session.Windows),
            tooltip: session.Windows === 1 ? "Window" : "Windows",
          });
        }

        return (
          <List.Item
            key={index}
            title={session.Name}
            keywords={session.Alias ? [session.Alias] : undefined}
            subtitle={session.TmuxWindows?.map((window) => window.Name).join("  ")}
            icon={getIcon(session)}
            accessories={accessories}
            actions={
              <ActionPanel>
                <Action title="Connect to Session" onAction={() => connect(session.Name)} />
                {session.Src === "tmux" && (
                  <Action.Push
                    title="Search Windows"
                    icon={Icon.AppWindowList}
                    target={<WindowList session={session.Name} />}
                  />
                )}
                {session.Worktree && (
                  <Action.OpenInBrowser
                    title="Open Issue or Pull Request"
                    url={getWorktreeUrl(session.Worktree)}
                    shortcut={Keyboard.Shortcut.Common.Open}
                  />
                )}
                {refreshAction}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
