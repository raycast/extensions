import {
  Action,
  ActionPanel,
  Icon,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import type { ReactElement } from "react";
import {
  credentialErrorOpensPreferences,
  credentialErrorTitle,
} from "@/modules/boxd/lib/auth";

type CredentialErrorViewProps = Readonly<{
  error: Error;
  onRetry: () => void;
}>;

export function CredentialErrorView({
  error,
  onRetry,
}: CredentialErrorViewProps): ReactElement {
  const showPreferences = credentialErrorOpensPreferences(error);

  return (
    <List>
      <List.EmptyView
        title={credentialErrorTitle(error)}
        description={error.message}
        icon={Icon.ExclamationMark}
        actions={
          <ActionPanel>
            {showPreferences && (
              <Action
                title="Open Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            )}
            <Action
              title="Try Again"
              icon={Icon.ArrowClockwise}
              onAction={onRetry}
            />
          </ActionPanel>
        }
      />
    </List>
  );
}
