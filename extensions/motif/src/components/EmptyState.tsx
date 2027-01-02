import { Action, ActionPanel, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { ReactNode } from "react";
import { errorText } from "../lib/cli";
import { EngineNotFoundError } from "../lib/engine";
import { INSTALL_GUIDE } from "../lib/links";

export const RetryAction = ({ onRetry }: { onRetry: () => void }) => (
  <Action title="Try Again" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={onRetry} />
);

/** What a view shows instead of items: what went wrong, or what to do next. */
export function EmptyState({
  as: View,
  error,
  onRetry,
  title,
  description,
  icon = Icon.MagnifyingGlass,
  children,
}: {
  /** The view's own kind of empty view: `Grid.EmptyView` or `List.EmptyView`. */
  as: typeof List.EmptyView;
  error?: Error;
  onRetry: () => void;
  title: string;
  description: string;
  icon?: Icon;
  /** Actions for the next step. */
  children?: ReactNode;
}) {
  if (!error) {
    return (
      <View
        icon={icon}
        title={title}
        description={description}
        actions={
          <ActionPanel>
            {children}
            <RetryAction onRetry={onRetry} />
          </ActionPanel>
        }
      />
    );
  }

  const preferences = (
    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
  );
  if (error instanceof EngineNotFoundError && error.misconfigured) {
    return (
      <View
        icon={Icon.Gear}
        title="Motif Command Is Wrong"
        description={`${error.message}\nCorrect it, or leave it empty to find motif automatically.`}
        actions={
          <ActionPanel>
            {preferences}
            <RetryAction onRetry={onRetry} />
          </ActionPanel>
        }
      />
    );
  }

  const missing = error instanceof EngineNotFoundError;
  return (
    <View
      icon={missing ? Icon.Download : Icon.Warning}
      title={missing ? "Motif Is Not Set Up" : "Motif Could Not Answer"}
      description={
        missing
          ? `${error.message} Follow the install guide, or set Motif Command in the extension's preferences.`
          : errorText(error)
      }
      actions={
        <ActionPanel>
          {missing && <Action.OpenInBrowser title="Open Install Guide" url={INSTALL_GUIDE} />}
          <RetryAction onRetry={onRetry} />
          {preferences}
        </ActionPanel>
      }
    />
  );
}
