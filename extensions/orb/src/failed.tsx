import { Action, ActionPanel, Icon, List } from "@raycast/api";

export function Failed(props: { title: string; description?: string; retry: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={props.title}
      description={props.description}
      actions={
        <ActionPanel>
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={props.retry} />
        </ActionPanel>
      }
    />
  );
}
