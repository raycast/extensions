import { getPreferenceValues, Keyboard } from "@raycast/api";

// Raycast preferences have no lists, so the New Tab Commands preference holds several on its one line
const SEPARATOR = ";;";

/** The commands in the New Tab Commands preference, without blanks or repeats. The first is typed into new tabs. */
export function commands(preference = getPreferenceValues<Preferences>().command) {
  const all = (preference ?? "").split(SEPARATOR).map((command) => command.trim());
  return [...new Set(all.filter(Boolean))];
}

/**
 * The preference with a command added at the end, or nothing when it is one already or would be
 * split by the separator. An extension can't write its preferences, so this is for pasting there.
 */
export function withCommand(command: string, preference?: string) {
  const known = commands(preference);
  if (command.includes(SEPARATOR) || known.includes(command)) return;
  return [...known, command].join(` ${SEPARATOR} `);
}

type Shortcuts = { rename: Keyboard.Shortcut; closeSession: Keyboard.Shortcut; go?: Keyboard.Shortcut };

/** The keys of the Keyboard Shortcuts preference: this extension's, or those people coming from Tmux Sessioner know */
export function shortcuts(): Shortcuts {
  return getPreferenceValues<Preferences>().shortcuts === "tmux-sessioner"
    ? {
        rename: { modifiers: ["cmd", "opt"], key: "r" },
        closeSession: { modifiers: ["cmd", "opt"], key: "x" },
        go: { modifiers: ["cmd"], key: "return" },
      }
    : {
        rename: { modifiers: ["cmd", "shift"], key: "e" },
        closeSession: Keyboard.Shortcut.Common.RemoveAll,
      };
}
