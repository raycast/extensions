import { Action, ActionPanel, Icon, List } from "@raycast/api";

import { explainFailure } from "./failure";

/** A list's or a grid's own empty view, so one failure view serves both. */
export type EmptyViewComponent = typeof List.EmptyView;

/** A read that failed, in the view: what went wrong, the way out when there is one, and Try Again. */
export function ErrorView({
  EmptyView,
  error,
  onRetry,
  title,
  message,
}: {
  EmptyView: EmptyViewComponent;
  error: Error;
  onRetry: () => void;
  title: string;
  message?: string;
}) {
  const failure = explainFailure(error, title, message);
  return (
    <EmptyView
      icon={failure.icon}
      title={failure.title}
      description={failure.message}
      actions={
        <ActionPanel>
          {failure.action ? (
            <Action title={failure.action.title} icon={Icon.Gear} onAction={failure.action.onAction} />
          ) : null}
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
        </ActionPanel>
      }
    />
  );
}
