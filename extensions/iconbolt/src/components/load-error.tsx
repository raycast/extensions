import { Action, ActionPanel, Grid, Icon, Keyboard } from "@raycast/api";

interface LoadErrorProps {
  title: string;
  error: Error;
  onRetry: () => unknown;
}

/** Fills a grid that has nothing to show because loading failed. */
export const LoadError = ({ title, error, onRetry }: LoadErrorProps) => (
  <Grid.EmptyView
    icon={Icon.Warning}
    title={title}
    description={error.message}
    actions={
      <ActionPanel>
        <Action
          title="Try Again"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={() => void onRetry()}
        />
      </ActionPanel>
    }
  />
);
