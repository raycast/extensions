import { Action, ActionPanel, Icon } from "@raycast/api";

const modifiers = [
  { key: "1", symbol: "⌃", name: "Control" },
  { key: "2", symbol: "⌥", name: "Option" },
  { key: "3", symbol: "⌘", name: "Command" },
  { key: "4", symbol: "⇧", name: "Shift" },
] as const;

export function ModifierActions({ onAppend }: { onAppend: (symbol: string) => void }) {
  return (
    <ActionPanel.Section title="Append to Keys">
      {modifiers.map(({ key, name, symbol }) => (
        <Action
          key={key}
          icon={Icon.Plus}
          title={`Append ${symbol} (${name})`}
          shortcut={{ macOS: { modifiers: ["cmd"], key }, Windows: { modifiers: ["ctrl", "shift"], key } }}
          onAction={() => onAppend(symbol)}
        />
      ))}
    </ActionPanel.Section>
  );
}
