import { Action, Icon } from "@raycast/api";

/** On rows and empty views alike, so signing out never needs a task. */
export function SignOutAction({ onSignOut }: { onSignOut: () => void }) {
  return (
    <Action
      title="Sign out of Sunsama"
      icon={Icon.Logout}
      onAction={onSignOut}
    />
  );
}
