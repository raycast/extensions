import { Action, ActionPanel, Icon, LaunchProps, openExtensionPreferences } from "@raycast/api";
import { ReactNode } from "react";
import { TokenError } from "../../api/monobank";
import { shortcuts } from "../../data/shortcuts";
import { requestReload } from "../../services/widgets";
import { OpenableCommand, openCommand } from "../MenuBarFooter";

/** Opens one of the extension's commands. A widget can't push a view, so the full lists live in the commands. */
export function OpenCommandAction(props: {
  title: string;
  command: OpenableCommand;
  context?: LaunchProps["launchContext"];
}) {
  const { title, command, context } = props;
  return <Action title={title} icon={Icon.AppWindowList} onAction={() => openCommand(command, context)} />;
}

/**
 * A card's actions: `children` (the first one is what Enter and a click on the card run), then Reload. With a token
 * problem, opening the extension preferences comes first, since the card only says what's wrong with the token.
 * `revalidate` is the data hook's.
 */
export default function WidgetActions(props: {
  tokenError?: TokenError;
  revalidate: () => void;
  children?: ReactNode;
}) {
  const { tokenError, revalidate, children } = props;

  return (
    <ActionPanel>
      {tokenError && <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />}
      {children}
      <Action
        title="Reload"
        icon={Icon.ArrowClockwise}
        shortcut={shortcuts.refresh}
        onAction={() => {
          requestReload();
          revalidate();
        }}
      />
    </ActionPanel>
  );
}
