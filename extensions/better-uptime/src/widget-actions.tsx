import { Action, Icon, launchCommand, LaunchType } from "@raycast/api";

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
