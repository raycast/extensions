import type { ReactNode } from "react";
import { Action, ActionPanel, Icon, launchCommand, LaunchType, openExtensionPreferences, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { withDeadline } from "../lib/deadline";
import { errorMessage } from "../lib/errors";
import { getClient } from "../lib/preferences";
import type { BuzzClient } from "../lib/buzz-client";

/** The most items Raycast shows in one widget. */
export const MAX_WIDGET_ITEMS = 12;

/** Raycast ends a run after 30 seconds without saying why, so stop before that and say it. */
const RUN_LIMIT_MS = 25_000;

/**
 * A card in Root Search with one line per item.
 *
 * Raycast runs `load` whenever it shows the card, on the widget's interval, and
 * for previews, so it must only read. It also throws on a toast outside an
 * action, which is why a failure is shown on the card. The failure replaces
 * what was listed: old numbers would pass for current ones.
 */
export function ListWidget<T>(props: {
  load: (client: BuzzClient) => Promise<T>;
  /** What the card says when there are no items. */
  emptyState: (data: T) => { title: string; subtitle?: string };
  /** The card's own actions. Enter runs the first. */
  actions: ReactNode;
  /**
   * The `Widget.List.Item`s, the most important first: a small card leaves out
   * the last ones. Put a name and a message both in the title. To fit a subtitle
   * Raycast cuts the title first, which left one letter of the name.
   */
  children: (data: T) => ReactNode;
}) {
  const { isLoading, data, error, revalidate } = usePromise(
    async () => withDeadline(props.load(getClient()), RUN_LIMIT_MS),
    [],
    // Without this usePromise shows a toast of its own.
    { onError: () => undefined },
  );
  const refresh = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />;

  if (error) {
    return (
      <Widget.List
        isLoading={isLoading}
        layout={Widget.List.Layout.Rows}
        actions={
          <ActionPanel>
            {refresh}
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Could not load from Buzz" subtitle={errorMessage(error)} />
      </Widget.List>
    );
  }

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {props.actions}
          {refresh}
        </ActionPanel>
      }
    >
      {data !== undefined && <Widget.EmptyState {...props.emptyState(data)} />}
      {data !== undefined && props.children(data)}
    </Widget.List>
  );
}

/** Opens one of this extension's commands, which is the only way from a card to a view. */
export function OpenCommand(props: {
  name: string;
  title: string;
  icon?: Icon;
  context?: Record<string, string | boolean>;
}) {
  return (
    <Action
      title={props.title}
      icon={props.icon}
      onAction={() => launchCommand({ name: props.name, type: LaunchType.UserInitiated, context: props.context })}
    />
  );
}
