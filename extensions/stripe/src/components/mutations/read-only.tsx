import { Action, ActionPanel, Form, Icon, List, showToast, Toast } from "@raycast/api";
import { openManageAccounts, ProfileSwitcherActions } from "@src/components/organisms/profile-switcher";

export const readOnlyDescription = (profileName: string | undefined) =>
  `${profileName ? `"${profileName}"` : "This account"} is read-only, so actions that change Stripe data are hidden. Turn off Read-only for it in Manage Stripe Accounts, or switch to another account.`;

/** Shown when a write is attempted on a read-only profile (defense in depth: the action should be hidden). */
export const showReadOnlyToast = (profileName: string | undefined) =>
  showToast({
    style: Toast.Style.Failure,
    title: "This Account Is Read-only",
    message: `${profileName ?? "The active account"} is marked read-only. Nothing was changed.`,
    primaryAction: { title: "Open Manage Stripe Accounts", onAction: () => void openManageAccounts() },
  });

const ReadOnlyActions = () => (
  <ActionPanel>
    <Action title="Open Manage Stripe Accounts" icon={Icon.Person} onAction={openManageAccounts} />
    <ProfileSwitcherActions showManageAccounts={false} />
  </ActionPanel>
);

/** Replaces a create form when the active profile is read-only. */
export const ReadOnlyForm = ({ profileName, navigationTitle }: { profileName?: string; navigationTitle?: string }) => (
  <Form navigationTitle={navigationTitle} actions={<ReadOnlyActions />}>
    <Form.Description title="Read-only" text="This account is read-only." />
    <Form.Description text={readOnlyDescription(profileName)} />
  </Form>
);

/** Empty view for a list whose only purpose is to change Stripe data, when the active profile is read-only. */
export const ReadOnlyEmptyView = ({ profileName }: { profileName?: string }) => (
  <List.EmptyView
    icon={Icon.Lock}
    title="This Account Is Read-only"
    description={readOnlyDescription(profileName)}
    actions={<ReadOnlyActions />}
  />
);
