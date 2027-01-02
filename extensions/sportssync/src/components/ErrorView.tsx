import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { ReactNode } from "react";

/** Shown in place of "No results" when a request failed and there's no cached data to show. */
export function ErrorView({
  title,
  error,
  onRetry,
  children,
}: {
  title: string;
  error: Error;
  onRetry: () => void;
  children?: ReactNode;
}) {
  return (
    <List.EmptyView
      icon={{ source: Icon.Warning, tintColor: Color.Orange }}
      title={title}
      description={error.message}
      actions={
        <ActionPanel>
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
          {children}
        </ActionPanel>
      }
    />
  );
}
