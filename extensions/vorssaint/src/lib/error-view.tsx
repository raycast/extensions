import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { errorMessage, followGuidance, showFailure } from "./feedback";
import { SetupError } from "./setup";

/** Empty view for a list that could not load, with the fix as its first action. */
export function ErrorView({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  if (error instanceof SetupError) {
    const { guidance } = error;
    return (
      <List.EmptyView
        icon={Icon.Warning}
        title={guidance.title}
        description={guidance.description}
        actions={
          <ActionPanel>
            <Action
              title={guidance.actionTitle}
              icon={Icon.ArrowRight}
              onAction={async () => {
                try {
                  await followGuidance(guidance);
                } catch (actionError) {
                  await showFailure(
                    `Could Not ${guidance.actionTitle}`,
                    actionError,
                  );
                }
              }}
            />
            <Action
              title="Try Again"
              icon={Icon.ArrowClockwise}
              onAction={onRetry}
            />
          </ActionPanel>
        }
      />
    );
  }
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title="Could Not Read Vorssaint"
      description={errorMessage(error)}
      actions={
        <ActionPanel>
          <Action
            title="Try Again"
            icon={Icon.ArrowClockwise}
            onAction={onRetry}
          />
        </ActionPanel>
      }
    />
  );
}
