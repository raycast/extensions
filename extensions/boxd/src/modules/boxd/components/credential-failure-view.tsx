import {
  Action,
  ActionPanel,
  Icon,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import type { ReactElement } from "react";
import {
  credentialFailureOpensPreferencesFromError,
  credentialFailureTitleFromError,
} from "@/modules/boxd/lib/auth";
import type { CredentialError } from "@/modules/boxd/lib/auth/credential-error";

type CredentialFailureViewProps = Readonly<{
  failure: CredentialError;
  onRetry: () => void;
}>;

export function CredentialFailureView({
  failure,
  onRetry,
}: CredentialFailureViewProps): ReactElement {
  const showPreferences = credentialFailureOpensPreferencesFromError(failure);

  return (
    <List>
      <List.EmptyView
        title={credentialFailureTitleFromError(failure)}
        description={failure.message}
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
