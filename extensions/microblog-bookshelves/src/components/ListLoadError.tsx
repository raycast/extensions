import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";

interface Props {
  title: string;
  error: Error;
  onRetry: () => void;
  actions?: React.ReactNode;
}

export function ListLoadError({ title, error, onRetry, actions }: Props): React.JSX.Element {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={error.message}
      actions={
        <ActionPanel>
          <Action
            title="Retry"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRetry}
          />
          {actions}
        </ActionPanel>
      }
    />
  );
}
