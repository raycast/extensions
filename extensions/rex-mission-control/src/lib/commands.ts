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

const MODIFIERS: Record<string, Keyboard.KeyModifier> = {
  cmd: "cmd",
  command: "cmd",
  "⌘": "cmd",
  ctrl: "ctrl",
  control: "ctrl",
  "⌃": "ctrl",
  opt: "opt",
  option: "opt",
  alt: "opt",
  "⌥": "opt",
  shift: "shift",
  "⇧": "shift",
};

// Raycast's names for the keys that aren't one character, and what people type for them
const KEYS: Record<string, Keyboard.KeyEquivalent> = {
  return: "return",
  enter: "return",
  "↵": "return",
  escape: "escape",
  esc: "escape",
  backspace: "backspace",
  "⌫": "backspace",
  delete: "delete",
  del: "delete",
  deleteforward: "deleteForward",
  tab: "tab",
  "⇥": "tab",
  space: "space",
  plus: "+",
  arrowup: "arrowUp",
  up: "arrowUp",
  arrowdown: "arrowDown",
  down: "arrowDown",
  arrowleft: "arrowLeft",
  left: "arrowLeft",
  arrowright: "arrowRight",
  right: "arrowRight",
  pageup: "pageUp",
  pagedown: "pageDown",
  home: "home",
  end: "end",
};

/**
 * A shortcut typed as text, such as `cmd+opt+r` or `⌘⌥R`, or nothing when it isn't one.
 * It needs a modifier, so that it can't take over typing in the search bar.
 */
export function shortcut(text?: string): Keyboard.Shortcut | undefined {
  const parts = (text ?? "")
    .trim()
    .toLowerCase()
    // The separator is also a key: `cmd++` and `⌘+` end with it
    .replace(/([+⌘⌃⌥⇧]\s*)\+$/, "$1plus")
    .replace(/[⌘⌃⌥⇧]/g, (symbol) => `${symbol}+`)
    .split(/[+\s]+/)
    .filter(Boolean);
  const last = parts.pop();
  if (!last || parts.length === 0) return;

  const modifiers: Keyboard.KeyModifier[] = [];
  for (const part of parts) {
    const modifier = MODIFIERS[part];
    if (!modifier) return;
    if (!modifiers.includes(modifier)) modifiers.push(modifier);
  }

  const key = KEYS[last] ?? (last.length === 1 ? (last as Keyboard.KeyEquivalent) : undefined);
  if (!key) return;
  return { modifiers, key };
}

type Shortcuts = { rename: Keyboard.Shortcut; closeSession: Keyboard.Shortcut };

/** The keys for renaming and closing a session: those typed in the preferences, or this extension's */
export function shortcuts(): Shortcuts {
  const { renameShortcut, closeSessionShortcut } = getPreferenceValues<Preferences>();
  return {
    rename: shortcut(renameShortcut) ?? { modifiers: ["cmd", "shift"], key: "e" },
    closeSession: shortcut(closeSessionShortcut) ?? Keyboard.Shortcut.Common.RemoveAll,
  };
}
