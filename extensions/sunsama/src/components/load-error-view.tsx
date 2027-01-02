import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { SignOutAction } from "./sign-out-action";
import { escapeMarkdown } from "../lib/notes";

interface Props {
  title: string;
  error: Error;
  onRetry: () => void;
  onSignOut: () => void;
}

function RetryPanel({
  onRetry,
  onSignOut,
}: Pick<Props, "onRetry" | "onSignOut">) {
  return (
    <ActionPanel>
      <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
      <SignOutAction onSignOut={onSignOut} />
    </ActionPanel>
  );
}

/** Shown in place of a list that couldn't load, so it doesn't look empty. */
export function LoadErrorView({ title, error, onRetry, onSignOut }: Props) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={error.message}
      actions={<RetryPanel onRetry={onRetry} onSignOut={onSignOut} />}
    />
  );
}

/** The same as a row, for when other rows keep the empty view from showing. */
export function LoadErrorItem({
  title,
  error,
  onRetry,
  onSignOut,
  showDetails,
}: Props & { showDetails: boolean }) {
  return (
    <List.Item
      icon={{ source: Icon.Warning, tintColor: Color.Orange }}
      title={title}
      subtitle={showDetails ? undefined : error.message}
      detail={
        showDetails && (
          <List.Item.Detail markdown={escapeMarkdown(error.message)} />
        )
      }
      actions={<RetryPanel onRetry={onRetry} onSignOut={onSignOut} />}
    />
  );
}
