import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { describeError } from "../cli/errors";

export function ErrorView({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <List>
      <List.EmptyView
        icon={Icon.Warning}
        {...describeErrorForView(error)}
        actions={
          <ActionPanel>
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
          </ActionPanel>
        }
      />
    </List>
  );
}

export function describeErrorForView(error: unknown): { title: string; description: string } {
  const { title, message } = describeError(error);
  return { title, description: message };
}
