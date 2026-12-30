import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { escapeMarkdown } from "../lib/notes";

interface Props {
  title: string;
  error: Error;
  onRetry: () => void;
}

function RetryPanel({ onRetry }: Pick<Props, "onRetry">) {
  return (
    <ActionPanel>
      <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
    </ActionPanel>
  );
}

/** Shown in place of a list that couldn't load, so it doesn't look empty. */
export function LoadErrorView({ title, error, onRetry }: Props) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={error.message}
      actions={<RetryPanel onRetry={onRetry} />}
    />
  );
}

/** The same as a row, for when other rows keep the empty view from showing. */
export function LoadErrorItem({
  title,
  error,
  onRetry,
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
      actions={<RetryPanel onRetry={onRetry} />}
    />
  );
}
