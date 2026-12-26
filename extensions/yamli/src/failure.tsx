import { Action, ActionPanel, Icon, List } from "@raycast/api";

interface FailureProps {
  title: string;
  message: string;
  retry: () => unknown;
}

/** What a list shows in place of its content when that could not be loaded. */
export function Failure({ title, message, retry }: FailureProps) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={`${message}\nPress ↵ to try again.`}
      actions={
        <ActionPanel>
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => void retry()} />
        </ActionPanel>
      }
    />
  );
}
