import { Action, ActionPanel, Icon, Keyboard, List, showHUD } from "@raycast/api";
import { FixAction, SettingsActions } from "../components/fix-actions";
import type { AddressesModel, AddressRow } from "../lib/addresses";
import type { Readings } from "../lib/types";

/** Copy All (⌘⇧C): every known value as "Label: value" lines. */
export function CopyAllAction({ model }: { model: AddressesModel }) {
  if (!model.copyAll) return null;
  return (
    <Action.CopyToClipboard
      title="Copy All"
      icon={Icon.CopyClipboard}
      content={model.copyAll}
      shortcut={Keyboard.Shortcut.Common.Copy}
      onCopy={() => void showHUD("Copied all addresses")}
    />
  );
}

interface Props {
  model: AddressesModel;
  /** For Show Network Name on a hidden row. */
  readings: Readings;
  onChange: () => void;
  select: (id: string) => void;
  runSpeedTest: () => void;
}

/** Addresses, one row per value: Enter (or ⌘C) copies it. Pushed from the Addresses item. */
export function AddressList(p: Props) {
  return (
    <List navigationTitle="Addresses" searchBarPlaceholder="Filter addresses">
      {p.model.groups.map((g) => (
        <List.Section key={g.title} title={g.title}>
          {g.rows.map((row) => (
            <AddressListItem key={row.id} row={row} {...p} />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

function AddressListItem(p: Props & { row: AddressRow }) {
  const { row } = p;
  return (
    <List.Item
      title={row.label}
      subtitle={row.shown}
      keywords={row.copy ? [row.copy] : []}
      actions={
        <ActionPanel title={row.label}>
          <ActionPanel.Section>
            {row.copy !== null && (
              <Action.CopyToClipboard
                // A dynamic title: "Copy" plus the label as shown ("Copy Local IPv4").
                title={`Copy ${row.label}`}
                content={row.copy}
                shortcut={{ modifiers: ["cmd"], key: "c" }}
                onCopy={() => void showHUD(`Copied ${row.label}`)}
              />
            )}
            {row.hidden && p.model.nameFix && (
              <FixAction
                fix={p.model.nameFix}
                readings={p.readings}
                onChange={p.onChange}
                select={p.select}
                runSpeedTest={p.runSpeedTest}
              />
            )}
            <CopyAllAction model={p.model} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <SettingsActions />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
