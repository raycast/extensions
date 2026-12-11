import { Action, ActionPanel, Grid, Icon, List } from "@raycast/api";

// A failed request's empty view, apart from one for data that's genuinely missing, with a way to try again.
export default function ErrorView(props: {
  type?: "grid";
  title: string;
  error: Error;
  onRetry: () => void;
}) {
  const EmptyView = props.type === "grid" ? Grid.EmptyView : List.EmptyView;

  return (
    <EmptyView
      icon={Icon.Warning}
      title={props.title}
      description={props.error.message}
      actions={
        <ActionPanel>
          <Action
            title="Try Again"
            icon={Icon.ArrowClockwise}
            onAction={props.onRetry}
          />
        </ActionPanel>
      }
    />
  );
}
