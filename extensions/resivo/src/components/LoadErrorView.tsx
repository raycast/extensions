import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";

type LoadErrorViewProps = {
  title: string;
  error: Error;
  onRetry: () => void;
};

export const LoadErrorView = ({ title, error, onRetry }: LoadErrorViewProps) => (
  <List.EmptyView
    icon={Icon.ExclamationMark}
    title={title}
    description={error.message}
    actions={
      <ActionPanel>
        <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
        <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </ActionPanel>
    }
  />
);
