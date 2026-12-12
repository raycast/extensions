import { Action, Icon, LaunchType, launchCommand } from "@raycast/api";

/**
 * Actions for widget cards. Widgets can't push views or show forms: they open the Dashboard, copy, or launch one of
 * the extension's commands. None of them writes to Stripe.
 */

/**
 * Launches a command of this extension. Not caught on purpose: when a widget action throws (the command is disabled,
 * say), Raycast shows a failure toast and leaves the card as it is.
 */
export const openCommand = (name: string): Promise<void> => launchCommand({ name, type: LaunchType.UserInitiated });

export function OpenCommandAction(props: { title: string; command: string; icon?: Icon }) {
  const { title, command, icon = Icon.AppWindowList } = props;
  return <Action title={title} icon={icon} onAction={() => openCommand(command)} />;
}

export function ManageAccountsAction() {
  return <OpenCommandAction title="Manage Stripe Accounts" command="manage-profiles" icon={Icon.Person} />;
}

export function ReloadAction(props: { onReload: () => void }) {
  return <Action title="Reload" icon={Icon.ArrowClockwise} onAction={props.onReload} />;
}

export function OpenInDashboardAction(props: { title: string; url: string }) {
  return <Action.OpenInBrowser title={props.title} url={props.url} icon={Icon.Globe} />;
}
