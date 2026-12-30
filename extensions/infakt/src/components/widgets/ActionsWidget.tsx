import { ReactNode } from "react";

import { Action, ActionPanel, Icon } from "@raycast/api";

import { openCommand } from "@/utils/commands";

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
} as const;

export function ActionsWidget({ children, onReload, documents = "invoices" }: Props) {
  const { search, create } = COMMANDS[documents];

  return (
    <ActionPanel>
      {children}
      <Action title={search.title} icon={Icon.MagnifyingGlass} onAction={() => openCommand(search.name)} />
      <Action title={create.title} icon={create.icon} onAction={() => openCommand(create.name)} />
      <Action title="Reload" icon={Icon.ArrowClockwise} onAction={onReload} />
    </ActionPanel>
  );
}
