import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getNow } from "../bridge/modes";
import { useLiveRefresh } from "../components/live";

const commands = {
  now: "Open Now",
  messages: "Open Messages",
  todo: "Open Todos",
  updates: "Open Notices",
};

type Command = keyof typeof commands;

export function openMode(name: Command) {
  return (
    <Action
      title={commands[name]}
      icon={Icon.AppWindow}
      onAction={() => launchCommand({ name, type: LaunchType.UserInitiated })}
    />
  );
}

export function showInNow(itemId: string) {
  return (
    <ActionPanel>
      <Action
        title="Show in Now"
        icon={Icon.ArrowRight}
        onAction={() => launchCommand({ name: "now", type: LaunchType.UserInitiated, context: { itemId } })}
      />
    </ActionPanel>
  );
}

export function useNowCard(command: Command, emptyTitle: string) {
  const { data, error, isLoading, revalidate } = usePromise(() => getNow(undefined, AbortSignal.timeout(12_000)), [], {
    onError: () => undefined,
  });
  useLiveRefresh(revalidate, !isLoading);
  const actions = (
    <ActionPanel>
      {!error && openMode(command)}
      <Action title={error ? "Retry" : "Refresh"} icon={Icon.ArrowClockwise} onAction={revalidate} />
      {error && <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />}
    </ActionPanel>
  );
  const empty = error ? (
    <Widget.EmptyState title="Mail unavailable" subtitle="Open mxr or check the data folder" />
  ) : (
    <Widget.EmptyState title={data && !data.first_run.complete ? "Sorting mail" : emptyTitle} />
  );
  return { now: error ? undefined : data, isLoading, actions, empty };
}
