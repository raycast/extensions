import { Action, ActionPanel, type Keyboard } from "@raycast/api";
import { ACTION_ICONS } from "../icons";

// Roon's own names for what can be done with music besides playing it now.
const ACTIONS: { name: string; title: string; done: string; key: Keyboard.KeyEquivalent }[] = [
  { name: "Add Next", title: "Play Next", done: "Plays next", key: "n" },
  { name: "Queue", title: "Add to Queue", done: "Added to the queue", key: "a" },
  { name: "Start Radio", title: "Start Radio", done: "Started radio", key: "r" },
];

type Props = { onAction: (name: string, done: string) => void; canQueue?: boolean };

export const MoreActions = ({ onAction, canQueue = true }: Props) => (
  <ActionPanel.Section>
    {ACTIONS.filter(({ name }) => canQueue || name === "Start Radio").map(({ name, title, done, key }) => (
      <Action
        key={name}
        title={title}
        icon={ACTION_ICONS[name]}
        shortcut={{ modifiers: ["cmd", "shift"], key }}
        onAction={() => onAction(name, done)}
      />
    ))}
  </ActionPanel.Section>
);
