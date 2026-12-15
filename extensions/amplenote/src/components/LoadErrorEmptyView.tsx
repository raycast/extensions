import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";

/** Shown instead of "No results" when loading failed and there is nothing saved to show. */
export default function LoadErrorEmptyView(props: { title: string; error: Error; onRetry: () => void }) {
  return (
    <List.EmptyView
      icon={{ source: Icon.Warning, tintColor: Color.Red }}
      title={props.title}
      description={props.error.message}
      actions={
        <ActionPanel>
          <Action
            title="Retry"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={props.onRetry}
          />
        </ActionPanel>
      }
    />
  );
}
