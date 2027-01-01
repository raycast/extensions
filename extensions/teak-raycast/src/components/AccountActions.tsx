import { ActionPanel } from "@raycast/api";
import type { Effect } from "effect";
import { SignOutAction } from "./SignOutAction";

interface AccountActionsProps {
  beforeSignOut?: () => Effect.Effect<unknown>;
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
