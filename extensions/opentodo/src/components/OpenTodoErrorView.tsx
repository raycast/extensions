import {
  Action,
  ActionPanel,
  Icon,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import {
  formatErrorMessage,
  SERVER_UPDATE_TITLE,
  ServerUpdateRequiredError,
} from "../api/errors";

export function OpenTodoErrorView({
  error,
  title = "Could not connect to OpenTodo",
  onRetry,
}: {
  error: unknown;
  title?: string;
  onRetry: () => void;
}) {
  const updateRequired = error instanceof ServerUpdateRequiredError;
  return (
    <List.EmptyView
      icon={Icon.ExclamationMark}
      title={updateRequired ? SERVER_UPDATE_TITLE : title}
      description={
        updateRequired
          ? "This extension needs a newer OpenTodo API. Retry after updating the server."
          : formatErrorMessage(error)
      }
      actions={
        <ActionPanel>
          <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
          {!updateRequired && (
            <Action
              title="Open Extension Preferences"
              icon={Icon.Gear}
              onAction={openExtensionPreferences}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
