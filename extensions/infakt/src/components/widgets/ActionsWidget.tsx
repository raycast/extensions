import { ReactNode } from "react";

import { Action, ActionPanel, Icon, LaunchType, launchCommand } from "@raycast/api";

type Props = {
  /** Actions of the widget itself, shown before the common ones. */
  children?: ReactNode;
  onReload: () => void;
  /** What the widget shows, and so which commands it leads to. */
  documents?: keyof typeof COMMANDS;
};

const COMMANDS = {
  invoices: {
    search: { title: "Search Invoices", name: "search_invoices" },
    create: { title: "Create Invoice", name: "create_invoice", icon: Icon.NewDocument },
  },
  costs: {
    search: { title: "Search Costs", name: "search_costs" },
    create: { title: "Upload Cost", name: "upload_cost", icon: Icon.Upload },
  },
};

export function ActionsWidget({ children, onReload, documents = "invoices" }: Props) {
  const { search, create } = COMMANDS[documents];

  return (
    <ActionPanel>
      {children}
      <Action
        title={search.title}
        icon={Icon.MagnifyingGlass}
        onAction={() => launchCommand({ name: search.name, type: LaunchType.UserInitiated })}
      />
      <Action
        title={create.title}
        icon={create.icon}
        onAction={() => launchCommand({ name: create.name, type: LaunchType.UserInitiated })}
      />
      <Action title="Reload" icon={Icon.ArrowClockwise} onAction={onReload} />
    </ActionPanel>
  );
}
