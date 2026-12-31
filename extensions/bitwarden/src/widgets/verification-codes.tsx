import { Action, ActionPanel, LaunchType, Widget, launchCommand } from "@raycast/api";

export default function VerificationCodes() {
  // Raycast persists the last rendered card. Only the foreground command may display codes.
  return (
    <Widget.Status
      title="Verification Codes"
      subtitle="Bitwarden"
      isLoading={false}
      actions={
        <ActionPanel>
          <Action
            title="Open Authenticator"
            onAction={() => launchCommand({ name: "authenticator", type: LaunchType.UserInitiated })}
          />
        </ActionPanel>
      }
    />
  );
}
