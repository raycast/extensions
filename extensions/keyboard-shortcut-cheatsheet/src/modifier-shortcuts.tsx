import { Action, ActionPanel, Form, Icon } from "@raycast/api";

const modifiers = [
  { key: "1", symbol: "⌃", name: "Control" },
  { key: "2", symbol: "⌥", name: "Option" },
  { key: "3", symbol: "⌘", name: "Command" },
  { key: "4", symbol: "⇧", name: "Shift" },
  { key: "5", symbol: "⇪", name: "Caps Lock" },
] as const;

export function ModifierActions({ onAppend }: { onAppend: (symbol: string) => void }) {
  return (
    <ActionPanel.Section title="Append to Keys">
      {modifiers.map(({ key, name, symbol }) => (
        <Action
          key={key}
          icon={Icon.Plus}
          title={`Append ${symbol} (${name})`}
          shortcut={{ modifiers: ["cmd"], key }}
          onAction={() => onAppend(symbol)}
        />
      ))}
    </ActionPanel.Section>
  );
}

export function ModifierLegend() {
  return (
    <>
      <Form.Description
        title="Hold ⌘ and press"
        text={`\u2009${modifiers.map(({ key }) => key).join("\u2003\u2004\u200A")}`}
      />
      <Form.Description title="Inserts" text={modifiers.map(({ symbol }) => symbol).join("\u2003")} />
    </>
  );
}
