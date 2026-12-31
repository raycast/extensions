import { Action, ActionPanel, Icon, LaunchType, launchCommand, Widget } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { getStatus, Status } from "../lib/session";
import { batteryTitle } from "../lib/labels";

// Raycast ticks the countdown itself, but a visible card doesn't refresh on its own. Poll for changes made elsewhere,
// such as the menu bar, auto-off and the battery level.
const POLL_INTERVAL_MS = 1_000;

// A timer card that shows the current Doorstopper status: a countdown with a progress bar while a timer runs,
// "Enabled indefinitely" when there is no end time, and an empty state with an Enable action while disabled.
// The card type never changes, so it stays a timer as its state comes and goes.
function emptyState(status: Status | null): { title: string; subtitle: string } {
  if (!status) {
    return { title: "Status unavailable", subtitle: "Doorstopper's status could not be read" };
  }
  if (!status.on) {
    return { title: "Doorstopper is disabled", subtitle: "Enable it to keep your Mac awake with the lid closed" };
  }
  return { title: "Doorstopper is enabled indefinitely", subtitle: batteryTitle(status.battery) };
}

// A failed refresh leaves the old status on the card, so the subtitle says it may be out of date.
function withRefreshNote(text: string, stale: boolean): string {
  return stale ? `${text} · Couldn't refresh` : text;
}

export default function DoorstopperStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshFailed, setRefreshFailed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setStatus(await getStatus());
      setRefreshFailed(false);
    } catch {
      // Keep the last known status; a transient failure must not blank the card.
      setRefreshFailed(true);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const on = status?.on ?? false;
  const session = status?.session ?? null;
  const endsAt = session?.endsAt ?? null;
  const timed = on && endsAt != null;
  const empty = emptyState(status);
  const stale = refreshFailed && status !== null;

  // Actions launch commands with suppressHUD set, since the card shows the new state itself. While the status is
  // unknown, only offer a retry, so Enable can't replace a timer that is still running.
  const actions = (
    <ActionPanel>
      {status && on && (
        <Action
          title="Disable"
          icon={Icon.Stop}
          onAction={() =>
            launchCommand({ name: "disable", type: LaunchType.UserInitiated, context: { suppressHUD: true } })
          }
        />
      )}
      {status && !on && (
        <Action
          title="Enable"
          icon={Icon.Play}
          onAction={() =>
            launchCommand({ name: "enable", type: LaunchType.UserInitiated, context: { suppressHUD: true } })
          }
        />
      )}
      {status && (
        <Action
          title="Enable for Duration…"
          icon={Icon.Clock}
          onAction={() =>
            launchCommand({ name: "enable-for", type: LaunchType.UserInitiated, context: { suppressHUD: true } })
          }
        />
      )}
      {!status && <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />}
    </ActionPanel>
  );

  return (
    <Widget.Timer
      isLoading={isLoading}
      subtitle={timed ? withRefreshNote(batteryTitle(status?.battery), stale) : undefined}
      title="Doorstopper is enabled for"
      endsAt={timed ? (endsAt as number) : undefined}
      duration={timed && session ? (endsAt as number) - session.startedAt : undefined}
      actions={actions}
    >
      <Widget.EmptyState title={empty.title} subtitle={withRefreshNote(empty.subtitle, stale)} />
    </Widget.Timer>
  );
}
