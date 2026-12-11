import { Action, Icon, launchCommand, LaunchType } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { getTeamId } from "./team";

// Widgets can't push views, so they open one of the extension's commands instead
export function ActionOpenCommand({ title, name, icon }: { title: string; name: string; icon?: Icon }) {
  return (
    <Action
      title={title}
      icon={icon ?? Icon.AppWindowList}
      onAction={() => launchCommand({ name, type: LaunchType.UserInitiated })}
    />
  );
}

export function ActionRefresh({ onAction }: { onAction: () => void }) {
  return <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={onAction} />;
}

// The manifest's `interval` only refreshes a widget while it's hidden, so a card that stays on screen refreshes itself
export function useRefreshWhileVisible(refresh: () => void, seconds: number) {
  const latestRefresh = useRef(refresh);
  latestRefresh.current = refresh;

  useEffect(() => {
    const timer = setInterval(() => latestRefresh.current(), seconds * 1000);
    return () => clearInterval(timer);
  }, [seconds]);
}

// How often a visible widget checks whether another team was picked with Switch Team, in milliseconds.
// It's a small read from disk, not a request.
const TEAM_CHECK_INTERVAL = 3000;

// The team the widget should show. It follows Switch Team within a few seconds while the widget is visible,
// and its data is cached by it, so each team's card comes back at once.
export function useTeamId() {
  const [teamId, setTeamId] = useState(getTeamId);

  useEffect(() => {
    const timer = setInterval(() => setTeamId(getTeamId()), TEAM_CHECK_INTERVAL);
    return () => clearInterval(timer);
  }, []);

  return teamId;
}
