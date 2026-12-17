import { ReactNode } from "react";

import { Action, ActionPanel, Icon, LaunchType, launchCommand } from "@raycast/api";

type Props = {
  /** Actions of the widget itself, shown before the common ones. */
  children?: ReactNode;
  onReload: () => void;
};

export function ActionsWidget({ children, onReload }: Props) {
  return (
    <ActionPanel>
      {children}
      <Action
        title="Search Invoices"
        icon={Icon.MagnifyingGlass}
        onAction={() => launchCommand({ name: "search_invoices", type: LaunchType.UserInitiated })}
      />
      <Action
        title="Create Invoice"
        icon={Icon.NewDocument}
        onAction={() => launchCommand({ name: "create_invoice", type: LaunchType.UserInitiated })}
      />
      <Action title="Reload" icon={Icon.ArrowClockwise} onAction={onReload} />
    </ActionPanel>
  );
}
