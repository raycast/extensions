import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useEffect } from "react";
import { showFailure } from "../lib/setup";

/**
 * A failed read never looks like an empty list. While cached rows are still on screen,
 * a toast says the refresh failed (with the setup fix when that's the cause); with nothing
 * to show, FailureEmptyView carries the error.
 */
export function useFailureToast(error: Error | undefined, showingRows: boolean, title: string) {
  useEffect(() => {
    if (error && showingRows) void showFailure(title, error);
  }, [error, showingRows, title]);
}

export function FailureEmptyView({ error, title, onRetry }: { error: Error; title: string; onRetry: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={error.message}
      actions={
        <ActionPanel>
          <Action
            title="Try Again"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRetry}
          />
        </ActionPanel>
      }
    />
  );
}
