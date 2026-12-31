import { Keyboard, getPreferenceValues } from "@raycast/api";

/**
 * The actions whose shortcut can be changed, with their preference (see `preferences` in package.json), the
 * name shown when a setting is wrong, and the default. The defaults here must match those in package.json.
 */
const ACTIONS = {
  toggleMode: { preference: "shortcutToggleMode", title: "Switch Favorites / All Apps", default: "cmd+shift+a" },
  toggleFavorite: {
    preference: "shortcutToggleFavorite",
    title: "Add to / Remove from Favorites",
    default: "cmd+shift+f",
  },
  quit: { preference: "shortcutQuit", title: "Quit Application", default: "ctrl+q" },
  pickUp: { preference: "shortcutPickUp", title: "Pick Up to Move / Cancel Move", default: "cmd+shift+m" },
  moveUp: { preference: "shortcutMoveUp", title: "Move Up", default: "cmd+shift+arrowUp" },
  moveDown: { preference: "shortcutMoveDown", title: "Move Down", default: "cmd+shift+arrowDown" },
  remove: { preference: "shortcutRemove", title: "Remove from List", default: "ctrl+x" },
  separatorBelow: { preference: "shortcutSeparatorBelow", title: "Add Separator Below", default: "cmd+s" },
  separatorAbove: { preference: "shortcutSeparatorAbove", title: "Add Separator Above", default: "cmd+d" },
  renameGroup: { preference: "shortcutRenameGroup", title: "Name / Rename Group", default: "cmd+e" },
  removeSeparator: {
    preference: "shortcutRemoveSeparator",
    title: "Remove Separator Above Group",
    default: "ctrl+shift+x",
  },
  addApplication: { preference: "shortcutAddApplication", title: "Add Application", default: "cmd+n" },
  addFromDock: { preference: "shortcutAddFromDock", title: "Add New Apps from Dock", default: "cmd+r" },
} as const satisfies Record<string, { preference: keyof Preferences; title: string; default: string }>;

export type ShortcutAction = keyof typeof ACTIONS;
export type Shortcuts = Record<ShortcutAction, Keyboard.Shortcut | undefined>;
export type ShortcutProblem = { title: string; value: string; reason: string };

/** Written in a setting to leave an action without a shortcut. */
const NONE = "none";

const MODIFIERS: Record<string, Keyboard.KeyModifier> = {
  cmd: "cmd",
  command: "cmd",
  ctrl: "ctrl",
  control: "ctrl",
  opt: "opt",
  option: "opt",
  alt: "opt",
  shift: "shift",
};

const KEY_ALIASES: Record<string, Keyboard.KeyEquivalent> = {
  up: "arrowUp",
  down: "arrowDown",
  left: "arrowLeft",
  right: "arrowRight",
  "↑": "arrowUp",
  "↓": "arrowDown",
  "←": "arrowLeft",
  "→": "arrowRight",
  esc: "escape",
  del: "delete",
  "↵": "return",
};

const NAMED_KEYS: Keyboard.KeyEquivalent[] = [
  "return",
  "delete",
  "deleteForward",
  "tab",
  "arrowUp",
  "arrowDown",
  "arrowLeft",
  "arrowRight",
  "pageUp",
  "pageDown",
  "home",
  "end",
  "space",
  "escape",
  "enter",
  "backspace",
];
const SINGLE_KEYS = "abcdefghijklmnopqrstuvwxyz0123456789.,;=+-[]{}«»()/\\'`§^@$";

function parseKey(text: string): Keyboard.KeyEquivalent | undefined {
  const lower = text.toLowerCase();
  if (KEY_ALIASES[lower]) return KEY_ALIASES[lower];
  if (lower.length === 1) return SINGLE_KEYS.includes(lower) ? (lower as Keyboard.KeyEquivalent) : undefined;
  return NAMED_KEYS.find((key) => key.toLowerCase() === lower);
}

// Raycast keeps these for itself; an action bound to one of them would never fire.
const RESERVED = new Set(["cmd+k", "cmd+w", "cmd+q", "cmd+p", "cmd+,", "cmd+return", "cmd+escape"]);

const MODIFIER_ORDER: Keyboard.KeyModifier[] = ["ctrl", "opt", "shift", "cmd"];

function canonical(shortcut: { modifiers: Keyboard.KeyModifier[]; key: Keyboard.KeyEquivalent }): string {
  return [...MODIFIER_ORDER.filter((modifier) => shortcut.modifiers.includes(modifier)), shortcut.key].join("+");
}

/**
 * Reads a shortcut written as `cmd+shift+a` (also `⇧⌘A`, `Command + Shift + A`, `ctrl+up`).
 * Returns a string with the reason when the text is not a usable shortcut.
 */
export function parseShortcut(
  text: string,
): { modifiers: Keyboard.KeyModifier[]; key: Keyboard.KeyEquivalent } | string {
  const spelled = text
    .trim()
    .replace(/⌘/g, "cmd+")
    .replace(/⇧/g, "shift+")
    .replace(/⌥/g, "opt+")
    .replace(/⌃/g, "ctrl+");
  // A trailing "+" is the plus key itself: "cmd++".
  const plusKey = /\+\s*\+$/.test(spelled) || spelled === "+";
  const parts = (plusKey ? spelled.replace(/\+\s*$/, "") : spelled)
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);
  if (plusKey) parts.push("+");
  if (parts.length === 0) return "it is empty";

  const key = parseKey(parts[parts.length - 1]);
  if (!key) return `"${parts[parts.length - 1]}" is not a key`;

  const modifiers: Keyboard.KeyModifier[] = [];
  for (const part of parts.slice(0, -1)) {
    const modifier = MODIFIERS[part.toLowerCase()];
    if (!modifier) return `"${part}" is not a modifier (use cmd, ctrl, opt, shift)`;
    if (!modifiers.includes(modifier)) modifiers.push(modifier);
  }
  // Without ⌘, ⌃ or ⌥ the keys would be typed into the search field instead.
  if (!modifiers.some((modifier) => modifier !== "shift")) return "it needs cmd, ctrl or opt";

  const shortcut = { modifiers, key };
  if (RESERVED.has(canonical(shortcut))) return "Raycast reserves it";
  return shortcut;
}

const MODIFIER_SYMBOLS: Record<string, string> = { ctrl: "⌃", opt: "⌥", alt: "⌥", shift: "⇧", cmd: "⌘" };
const KEY_SYMBOLS: Record<string, string> = {
  arrowUp: "↑",
  arrowDown: "↓",
  arrowLeft: "←",
  arrowRight: "→",
  return: "↵",
  enter: "⌤",
  delete: "⌫",
  backspace: "⌫",
  deleteForward: "⌦",
  tab: "⇥",
  escape: "⎋",
  space: "Space",
  pageUp: "⇞",
  pageDown: "⇟",
  home: "↖",
  end: "↘",
};

/** The shortcut the way macOS writes it, e.g. `⇧⌘A`. Empty when the action has no shortcut. */
export function formatShortcut(shortcut: Keyboard.Shortcut | undefined): string {
  if (!shortcut || !("modifiers" in shortcut)) return "";
  const modifiers = MODIFIER_ORDER.filter((modifier) => shortcut.modifiers.includes(modifier));
  return (
    modifiers.map((modifier) => MODIFIER_SYMBOLS[modifier]).join("") +
    (KEY_SYMBOLS[shortcut.key] ?? shortcut.key.toUpperCase())
  );
}

/**
 * The shortcuts from the extension's preferences. A setting that cannot be used falls back to the default and
 * is reported in `problems`, as is a shortcut given to two actions.
 */
export function loadShortcuts(): { shortcuts: Shortcuts; problems: ShortcutProblem[] } {
  const preferences = getPreferenceValues<Preferences>();
  const shortcuts = {} as Shortcuts;
  const problems: ShortcutProblem[] = [];
  const taken = new Map<string, string>();

  for (const name of Object.keys(ACTIONS) as ShortcutAction[]) {
    const action = ACTIONS[name];
    const value = (preferences[action.preference] ?? "").trim();
    if (value.toLowerCase() === NONE) {
      shortcuts[name] = undefined;
      continue;
    }
    let parsed = parseShortcut(value || action.default);
    if (typeof parsed === "string") {
      problems.push({ title: action.title, value, reason: parsed });
      parsed = parseShortcut(action.default);
      if (typeof parsed === "string") continue;
    }
    const other = taken.get(canonical(parsed));
    if (other) problems.push({ title: action.title, value, reason: `"${other}" uses it too` });
    else taken.set(canonical(parsed), action.title);
    shortcuts[name] = parsed;
  }
  return { shortcuts, problems };
}
