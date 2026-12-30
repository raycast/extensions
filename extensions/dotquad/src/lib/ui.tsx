import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import type { Grade } from "@dotquad/net";
import { gradeTone } from "@dotquad/net";

/** Dotquad's green and amber, for light and dark. */
export const SIGNAL: Color.Dynamic = { light: "#0B5E57", dark: "#86CDBB" };
export const FLAG: Color.Dynamic = { light: "#A1520B", dark: "#E5A550" };

export function gradeColor(grade: Grade | null): Color.ColorLike {
  if (!grade) return Color.SecondaryText;
  const tone = gradeTone(grade);
  return tone === "ok" ? SIGNAL : tone === "flag" ? FLAG : Color.SecondaryText;
}

export const OPEN: Keyboard.Shortcut = { modifiers: ["cmd"], key: "o" };
export const COPY_ALL: Keyboard.Shortcut = { modifiers: ["cmd", "shift"], key: "c" };
export const COPY_JSON: Keyboard.Shortcut = { modifiers: ["cmd", "shift"], key: "j" };
export const RELOAD: Keyboard.Shortcut = { modifiers: ["cmd"], key: "r" };

/** What went wrong, and a way to try again. */
export function Failure({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <List.EmptyView
      icon={{ source: Icon.ExclamationMark, tintColor: FLAG }}
      title="Couldn't Get a Result"
      description={error.message}
      actions={
        <ActionPanel>
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
        </ActionPanel>
      }
    />
  );
}
