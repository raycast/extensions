import { Action, ActionPanel, Icon, List } from "@raycast/api";

export function Problem(props: { error?: Error; description: string; onRetry: () => void }) {
  return (
    <List.EmptyView
      icon={props.error ? Icon.Warning : Icon.Clock}
      title={props.error ? "Couldn't Load the Data" : "No Data Yet"}
      description={props.error?.message ?? props.description}
      actions={
        <ActionPanel>
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={props.onRetry} />
        </ActionPanel>
      }
    />
  );
}
