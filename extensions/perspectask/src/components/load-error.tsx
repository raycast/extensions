import { Action, ActionPanel, Color, Grid, Icon, List } from "@raycast/api";

interface Props {
  title: string;
  error: Error;
  onRetry: () => void;
}

const icon = { source: Icon.Warning, tintColor: Color.Red };

function actions(onRetry: () => void) {
  return (
    <ActionPanel>
      <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
    </ActionPanel>
  );
}

/** Shown when the first load fails and nothing is cached, so a failure never reads as an empty account. */
export function ListLoadError({ title, error, onRetry }: Props) {
  return <List.EmptyView icon={icon} title={title} description={error.message} actions={actions(onRetry)} />;
}

export function GridLoadError({ title, error, onRetry }: Props) {
  return <Grid.EmptyView icon={icon} title={title} description={error.message} actions={actions(onRetry)} />;
}
