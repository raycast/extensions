import {
  Action,
  ActionPanel,
  Alert,
  closeMainWindow,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  PopToRootType,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { getProcessIcon } from "./lib/process-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  destroySession,
  listSessions,
  loadRemoteSessions,
  loadSessionWindows,
  renameSession,
  selectRemoteSession,
  selectSession,
} from "./lib/rex";
import { NewSessionForm } from "./new-session-form";
import { type RenameSessionHandler, RenameSessionForm } from "./rename-session-form";
import type { RexSession } from "./types";

// Keeps the warning toast readable when several hosts are offline at once.
const MAX_UNAVAILABLE_HOSTS = 3;

function sessionKey(session: RexSession): string {
  const server = session.host ? (session.host.server ?? session.host.id) : "local";

  // Server-assigned session IDs can repeat across hosts, so host is part of the identity.
  return `${server}:${session.session_id}`;
}

export default function Sessions() {
  const { push } = useNavigation();
  const [showTabs, setShowTabs] = useState(false);
  const { data, error, isLoading, revalidate } = useCachedPromise(listSessions, [], {
    keepPreviousData: true,
    failureToastOptions: { title: "Could Not Load Local Sessions" },
  });
  // Remote hosts load separately so a slow or offline host never delays the local list.
  const {
    data: remoteData,
    error: remoteError,
    isLoading: isRemoteLoading,
    revalidate: revalidateRemote,
  } = useCachedPromise(loadRemoteSessions, [], {
    keepPreviousData: true,
    failureToastOptions: { title: "Could Not Load Remote Sessions" },
  });

  const sessions = useMemo(() => {
    const localHost = remoteData?.localHost;
    const localSessions = (data ?? []).map((session) => (localHost ? { ...session, host: localHost } : session));

    return [...localSessions, ...(remoteData?.sessions ?? [])];
  }, [data, remoteData]);
  const {
    data: sessionWindowsData,
    isLoading: areSessionWindowsLoading,
    revalidate: revalidateSessionWindows,
  } = useCachedPromise(loadSessionWindows, [sessions], {
    keepPreviousData: true,
    execute: showTabs && sessions.length > 0,
    failureToastOptions: { title: "Could Not Load Session Tabs" },
  });
  const windowsBySession = useMemo(
    () => new Map((sessionWindowsData?.sessions ?? []).map(({ session, windows }) => [sessionKey(session), windows])),
    [sessionWindowsData],
  );

  // Toasts key off joined strings so they do not re-fire for an unchanged result.
  const unavailableHostsKey = (remoteData?.unavailableHosts ?? []).join("\n");
  const hasSessions = sessions.length > 0;
  const unavailableHostsToast = useRef<Toast | undefined>(undefined);

  useEffect(() => {
    let active = true;
    const previousToast = unavailableHostsToast.current;
    unavailableHostsToast.current = undefined;
    void previousToast?.hide();

    if (!unavailableHostsKey) {
      return () => {
        active = false;
      };
    }

    const hosts = unavailableHostsKey.split("\n");
    const lines = hosts.slice(0, MAX_UNAVAILABLE_HOSTS).map((host) => `Could not list sessions on ${host}.`);

    if (hosts.length > MAX_UNAVAILABLE_HOSTS) {
      lines.push(`…and ${hosts.length - MAX_UNAVAILABLE_HOSTS} more hosts.`);
    }

    void showToast({
      style: Toast.Style.Failure,
      title: "Some Remote Sessions Could Not Load",
      message: lines.join("\n"),
    }).then((toast) => {
      if (active) {
        unavailableHostsToast.current = toast;
      } else {
        void toast.hide();
      }
    });

    return () => {
      active = false;
      void unavailableHostsToast.current?.hide();
      unavailableHostsToast.current = undefined;
    };
  }, [unavailableHostsKey]);

  const sessionWindowFailuresKey = (sessionWindowsData?.failedSessions ?? [])
    .map((failure) => `${failure.session_label}: ${failure.message}`)
    .join("\n");

  useEffect(() => {
    if (!showTabs || !sessionWindowFailuresKey) {
      return;
    }

    showToast({
      style: Toast.Style.Failure,
      title: "Some Session Tabs Could Not Load",
      message: sessionWindowFailuresKey,
    });
  }, [showTabs, sessionWindowFailuresKey]);

  // Settle independently so one failed query still refreshes the other list.
  const refresh = async () => {
    await Promise.allSettled([revalidate(), revalidateRemote(), ...(showTabs ? [revalidateSessionWindows()] : [])]);
  };

  const openSession = async (session: RexSession) => {
    try {
      if (session.host && !session.host.is_local) {
        await selectRemoteSession(session.host, session.session_id);
      } else {
        await selectSession(undefined, session.session_id);
      }

      await closeMainWindow({ popToRootType: PopToRootType.Immediate });
    } catch (openError) {
      await showFailureToast(openError, { title: "Could Not Open Session" });
    }
  };

  const openWindow = async (session: RexSession, windowId: string) => {
    try {
      if (session.host && !session.host.is_local) {
        await selectRemoteSession(session.host, session.session_id, windowId);
      } else {
        await selectSession(undefined, session.session_id, windowId);
      }

      await closeMainWindow({ popToRootType: PopToRootType.Immediate });
    } catch (openError) {
      await showFailureToast(openError, { title: "Could Not Open Tab" });
    }
  };

  const closeSession = async (session: RexSession) => {
    const confirmed = await confirmAlert({
      icon: { source: Icon.Trash, tintColor: Color.Red },
      title: `Close “${session.label}”?`,
      message:
        "This destroys the session and closes all of its terminal blocks, terminating any programs running in them.",
      primaryAction: {
        title: "Close Session",
        style: Alert.ActionStyle.Destructive,
      },
    });

    if (!confirmed) {
      return;
    }

    try {
      await destroySession(session.session_id, session.host);
      await refresh();
    } catch (closeError) {
      await showFailureToast(closeError, { title: "Could Not Close Session" });
    }
  };

  const newSession = () => {
    push(<NewSessionForm onSessionCreated={refresh} />);
  };

  const startRenameSession = (session: RexSession) => {
    const onRename: RenameSessionHandler = (label) => renameSession(session.session_id, label, session.host);
    push(<RenameSessionForm currentLabel={session.label} onRename={onRename} onSessionRenamed={refresh} />);
  };

  const toggleTabsAction = (
    <Action
      title="Toggle Tabs"
      icon={Icon.AppWindow}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "t" },
        Windows: { modifiers: ["ctrl", "shift"], key: "t" },
      }}
      onAction={() => setShowTabs((value) => !value)}
    />
  );

  const newSessionAction = (
    <Action
      title="New Session"
      icon={Icon.Plus}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "n" },
        Windows: { modifiers: ["ctrl", "shift"], key: "n" },
      }}
      onAction={newSession}
    />
  );

  const emptyViewActions = (
    <ActionPanel>
      {newSessionAction}
      <Action
        title="Refresh Sessions"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refresh}
      />
      <ActionPanel.Section title="View">{toggleTabsAction}</ActionPanel.Section>
    </ActionPanel>
  );

  // With no rows to show, any failed source means the list is unknown, not empty.
  const loadFailures = [
    error && `Local: ${error.message}`,
    remoteError && `Remote: ${remoteError.message}`,
    ...(remoteData?.unavailableHosts ?? []).map((host) => `Could not list sessions on ${host}.`),
  ].filter((line): line is string => Boolean(line));

  const isInitialLoad =
    isLoading || (isRemoteLoading && sessions.length === 0) || (showTabs && areSessionWindowsLoading);

  return (
    <List
      isLoading={isInitialLoad}
      searchBarPlaceholder={showTabs ? "Filter Rex Sessions and Tabs..." : "Filter Rex sessions"}
    >
      {loadFailures.length > 0 && !hasSessions && !isLoading && !isRemoteLoading ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Rex Sessions"
          description={loadFailures.join("\n")}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={refresh} />
              <ActionPanel.Section>{newSessionAction}</ActionPanel.Section>
            </ActionPanel>
          }
        />
      ) : sessions.length === 0 && !isRemoteLoading ? (
        <List.EmptyView
          icon={Icon.Terminal}
          title="No Rex Sessions"
          description="Create a session to get started."
          actions={emptyViewActions}
        />
      ) : (
        sessions.flatMap((session) => {
          const key = sessionKey(session);
          const windows = showTabs ? (windowsBySession.get(key) ?? []) : [];

          return [
            <List.Item
              key={key}
              title={session.label}
              keywords={session.host?.label ? [session.host.label] : []}
              accessories={
                session.host?.label ? [{ text: { value: session.host.label, color: Color.SecondaryText } }] : undefined
              }
              icon={{ source: "rex-session.svg", tintColor: Color.PrimaryText }}
              actions={
                <ActionPanel>
                  <Action title="Open Session" icon={Icon.ArrowRight} onAction={() => openSession(session)} />
                  <ActionPanel.Section>
                    <Action
                      title="Rename Session"
                      icon={Icon.Pencil}
                      shortcut={{
                        macOS: { modifiers: ["cmd", "shift"], key: "e" },
                        Windows: { modifiers: ["ctrl", "shift"], key: "e" },
                      }}
                      onAction={() => startRenameSession(session)}
                    />
                    {newSessionAction}
                    <Action
                      title="Refresh Sessions"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={refresh}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section title="View">{toggleTabsAction}</ActionPanel.Section>
                  <ActionPanel.Section title="Copy">
                    <Action.CopyToClipboard
                      title="Copy Session Name"
                      content={session.label}
                      shortcut={Keyboard.Shortcut.Common.CopyName}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <Action
                      title="Close Session"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={() => closeSession(session)}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />,
            ...windows.map((window) => (
              <List.Item
                key={`${key}:${window.window_id}`}
                title={`↳ ${window.process_name ?? window.label}`}
                subtitle={window.directory}
                accessories={[
                  {
                    icon: getProcessIcon(window.process_name ?? "", window.process_path),
                    tooltip: window.process_name ?? window.label,
                  },
                ]}
                icon={{ source: Icon.Window, tintColor: "rgba(0, 0, 0, 0)" }}
                keywords={[
                  session.label,
                  session.host?.label,
                  window.label,
                  window.process_name,
                  window.directory,
                  window.cwd,
                ].filter((keyword): keyword is string => Boolean(keyword))}
                actions={
                  <ActionPanel>
                    <Action
                      title="Open Tab"
                      icon={Icon.ArrowRight}
                      onAction={() => openWindow(session, window.window_id)}
                    />
                    <ActionPanel.Section>
                      <Action
                        title="Refresh Sessions"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={refresh}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section title="View">{toggleTabsAction}</ActionPanel.Section>
                    <ActionPanel.Section title="Copy">
                      <Action.CopyToClipboard
                        title="Copy Tab Name"
                        content={[window.process_name ?? window.label, window.directory]
                          .filter((part): part is string => Boolean(part))
                          .join(" ")}
                        shortcut={Keyboard.Shortcut.Common.CopyName}
                      />
                      {window.cwd && (
                        <Action.CopyToClipboard
                          title="Copy Path"
                          content={window.cwd}
                          shortcut={{
                            macOS: { modifiers: ["ctrl", "cmd"], key: "c" },
                            Windows: { modifiers: ["ctrl"], key: "c" },
                          }}
                        />
                      )}
                      {window.process_name && (
                        <Action.CopyToClipboard
                          title="Copy Process"
                          content={window.process_name}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      )}
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            )),
          ];
        })
      )}
    </List>
  );
}
