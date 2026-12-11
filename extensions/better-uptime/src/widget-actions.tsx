import { Action, Icon, launchCommand, LaunchType } from "@raycast/api";
import { useEffect, useRef } from "react";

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
