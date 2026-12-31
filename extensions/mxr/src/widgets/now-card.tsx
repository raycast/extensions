import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { BridgeError, resetSessionTarget } from "../bridge/client";
import { getNow } from "../bridge/modes";
import { useLiveRefresh } from "../components/live";
import { useCommandSession } from "../components/session";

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

function unavailableSubtitle(error: unknown): string {
  if (error instanceof BridgeError) {
    switch (error.code) {
      case "selection_changed":
        return "Saved connection changed. Reopen Raycast";
      case "invalid_connection_state":
        return "Check saved connection with mxr connect --status";
      case "remote_unauthorized":
        return "Reconnect with mxr connect and approve on host";
      case "remote_mismatch":
        return "Remote workspace changed. Run mxr connect";
      case "remote_stopping":
        return "Remote mxr host is stopping. Retry shortly";
      case "remote_http_unavailable":
        return "Upgrade host or run mxr serve with --public-origin";
      case "remote_unreachable":
        return "Check remote mxr host or run mxr connect";
      default:
        if (error.remote) return "Check remote mxr host or run mxr connect";
    }
  }
  return "Open mxr, check the data folder or run mxr connect";
}

export function useNowCard(command: Command, emptyTitle: string) {
  useCommandSession();
  const { data, error, isLoading, revalidate } = usePromise(() => getNow(undefined, AbortSignal.timeout(12_000)), [], {
    onError: () => undefined,
  });
  useLiveRefresh(revalidate, !isLoading);
  const onRefresh = () => {
    if (error instanceof BridgeError && error.code === "selection_changed") {
      resetSessionTarget();
    }
    revalidate();
  };
  const actions = (
    <ActionPanel>
      {!error && openMode(command)}
      <Action title={error ? "Retry" : "Refresh"} icon={Icon.ArrowClockwise} onAction={onRefresh} />
      {error && <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />}
    </ActionPanel>
  );
  const empty = error ? (
    <Widget.EmptyState title="Mail unavailable" subtitle={unavailableSubtitle(error)} />
  ) : (
    <Widget.EmptyState title={data && !data.first_run.complete ? "Sorting mail" : emptyTitle} />
  );
  return { now: error ? undefined : data, isLoading, actions, empty };
}
