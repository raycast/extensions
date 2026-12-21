import { ActionPanel } from "@raycast/api";
import { SignOutAction } from "./SignOutAction";

interface AccountActionsProps {
  beforeSignOut?: () => Promise<unknown>;
  onSignedOut?: () => void;
}

export function AccountActions({
  beforeSignOut,
  onSignedOut,
}: AccountActionsProps) {
  return (
    <ActionPanel.Section title="Account">
      <SignOutAction beforeSignOut={beforeSignOut} onSignedOut={onSignedOut} />
    </ActionPanel.Section>
  );
}
