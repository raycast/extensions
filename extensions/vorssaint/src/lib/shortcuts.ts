export type Modifier = "control" | "option" | "shift" | "command";

export interface Shortcut {
  keyCode: number;
  modifiers: Modifier[];
}

/** The value Vorssaint stores when a shortcut was removed on purpose. */
export const CLEARED_SHORTCUT = "none";

const MODIFIER_ORDER: Modifier[] = ["control", "option", "shift", "command"];
const MODIFIER_SYMBOLS: Record<Modifier, string> = {
  control: "⌃",
  option: "⌥",
  shift: "⇧",
  command: "⌘",
};

/** macOS virtual key codes for the keys a shortcut is likely to use. */
const KEY_LABELS: Record<number, string> = {
  0: "A",
  1: "S",
  2: "D",
  3: "F",
  4: "H",
  5: "G",
  6: "Z",
  7: "X",
  8: "C",
  9: "V",
  11: "B",
  12: "Q",
  13: "W",
  14: "E",
  15: "R",
  16: "Y",
  17: "T",
  18: "1",
  19: "2",
  20: "3",
  21: "4",
  22: "6",
  23: "5",
  24: "=",
  25: "9",
  26: "7",
  27: "-",
  28: "8",
  29: "0",
  30: "]",
  31: "O",
  32: "U",
  33: "[",
  34: "I",
  35: "P",
  36: "↩",
  37: "L",
  38: "J",
  39: "'",
  40: "K",
  41: ";",
  42: "\\",
  43: ",",
  44: "/",
  45: "N",
  46: "M",
  47: ".",
  48: "⇥",
  49: "Space",
  50: "`",
  51: "⌫",
  53: "⎋",
  96: "F5",
  97: "F6",
  98: "F7",
  99: "F3",
  100: "F8",
  101: "F9",
  103: "F11",
  109: "F10",
  111: "F12",
  118: "F4",
  120: "F2",
  122: "F1",
  123: "←",
  124: "→",
  125: "↓",
  126: "↑",
};

/**
 * Parses Vorssaint's storage format, `control+option+command:40`: modifier
 * names joined by `+`, a colon, then the virtual key code. Returns undefined
 * for anything else, including the "cleared" marker.
 */
export function parseShortcut(raw: string | undefined): Shortcut | undefined {
  if (!raw) return undefined;
  const separator = raw.indexOf(":");
  if (separator < 0) return undefined;

  const code = raw.slice(separator + 1);
  if (!/^\d{1,3}$/.test(code)) return undefined;
  const keyCode = Number(code);
  if (keyCode > 127) return undefined;

  const modifiers = new Set<Modifier>();
  const names = raw.slice(0, separator);
  for (const name of names === "" ? [] : names.split("+")) {
    if (!MODIFIER_ORDER.includes(name as Modifier)) return undefined;
    modifiers.add(name as Modifier);
  }
  return {
    keyCode,
    modifiers: MODIFIER_ORDER.filter((modifier) => modifiers.has(modifier)),
  };
}

/** `⌃⌥⌘K`, in the order macOS shows modifiers. */
export function formatShortcut(shortcut: Shortcut): string {
  const key = KEY_LABELS[shortcut.keyCode] ?? `Key ${shortcut.keyCode}`;
  return shortcut.modifiers.map((m) => MODIFIER_SYMBOLS[m]).join("") + key;
}

/**
 * AppleScript that presses the shortcut through System Events. Only an integer
 * key code and fixed modifier words reach the script, so nothing needs escaping.
 */
export function keystrokeScript(shortcut: Shortcut): string {
  const press = `key code ${Math.trunc(shortcut.keyCode)}`;
  const using = shortcut.modifiers.map((m) => `${m} down`).join(", ");
  const command = using ? `${press} using {${using}}` : press;
  return `tell application "System Events" to ${command}`;
}
