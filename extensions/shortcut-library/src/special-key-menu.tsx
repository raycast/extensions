import { Action, ActionPanel, Icon } from "@raycast/api";

const specialKeyGroups = [
  {
    title: "Arrows",
    keys: [
      ["← Left Arrow", "←"],
      ["→ Right Arrow", "→"],
      ["↑ Up Arrow", "↑"],
      ["↓ Down Arrow", "↓"],
    ],
  },
  {
    title: "Editing and Navigation",
    keys: [
      ["⎋ Esc", "Esc"],
      ["⇥ Tab", "Tab"],
      ["↩ Return", "Return"],
      ["␣ Space", "Space"],
      ["⌫ Backspace", "Backspace"],
      ["⌦ Forward Delete", "Forward Delete"],
      ["↖ Home", "Home"],
      ["↘ End", "End"],
      ["⇞ Page Up", "Page Up"],
      ["⇟ Page Down", "Page Down"],
    ],
  },
  { title: "Function Keys", keys: Array.from({ length: 20 }, (_, i) => [`F${i + 1}`, `F${i + 1}`]) },
];

export function SpecialKeyMenu({ onInsert }: { onInsert: (key: string) => void }) {
  return (
    <ActionPanel.Submenu
      title="Insert Special Key"
      icon={Icon.Keyboard}
      shortcut={{ macOS: { modifiers: ["cmd"], key: "s" }, Windows: { modifiers: ["ctrl", "shift"], key: "k" } }}
    >
      {specialKeyGroups.map(({ title, keys }) => (
        <ActionPanel.Section key={title} title={title}>
          {keys.map(([label, key]) => (
            <Action key={key} title={label} onAction={() => onInsert(key)} />
          ))}
        </ActionPanel.Section>
      ))}
    </ActionPanel.Submenu>
  );
}
