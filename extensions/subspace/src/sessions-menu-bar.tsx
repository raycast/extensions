import { Icon, MenuBarExtra, openCommandPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { disconnectSession, focusSession, listSessions, openSubspaceApp, reportError } from "./lib/subspace";
import { Session } from "./lib/types";

const STATUS_TITLES: Record<Session["status"], string> = {
  connecting: "Connecting",
  connected: "Connected",
  disconnected: "Disconnected",
  failed: "Failed",
};

export default function SessionsMenuBar() {
  // listSessions never launches Subspace: it returns no sessions when the app is not running.
  const { data, isLoading, error, revalidate } = useCachedPromise(listSessions, [], { keepPreviousData: true });
  const sessions = data ?? [];
  const live = sessions.filter((s) => s.status === "connecting" || s.status === "connected");

  async function act(title: string, work: () => Promise<void>) {
    try {
      await work();
      revalidate();
    } catch (e) {
      await reportError(title, e);
    }
  }

  return (
    <MenuBarExtra
      icon={{ source: "icon.png" }}
      title={live.length > 0 ? String(live.length) : undefined}
      tooltip="Subspace Sessions"
      isLoading={isLoading}
    >
      {error && <MenuBarExtra.Item title={error.message} icon={Icon.ExclamationMark} onAction={revalidate} />}
      {!error && sessions.length === 0 && <MenuBarExtra.Item title="No Open Sessions" />}
      {sessions.length > 0 && (
        <MenuBarExtra.Section>
          {sessions.map((session) => (
            // One submenu per session, so the Show Window and Disconnect items never repeat at one level.
            <MenuBarExtra.Submenu
              key={session.sessionId}
              title={`${session.name} (${STATUS_TITLES[session.status]})`}
              icon={Icon.Desktop}
            >
              <MenuBarExtra.Item
                title="Show Window"
                icon={Icon.Window}
                onAction={() => act("Could not show the session", () => focusSession(session.sessionId))}
              />
              <MenuBarExtra.Item
                title="Disconnect"
                icon={Icon.XMarkCircle}
                onAction={() => act("Could not disconnect", () => disconnectSession(session.sessionId))}
              />
            </MenuBarExtra.Submenu>
          ))}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Open Subspace"
          icon={Icon.AppWindow}
          onAction={() => act("Could not open Subspace", openSubspaceApp)}
        />
        <MenuBarExtra.Item title="Configure Command" icon={Icon.Gear} onAction={openCommandPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
