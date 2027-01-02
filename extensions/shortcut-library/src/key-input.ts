const KEY_NAMES = [
  "Forward Delete",
  "Page Down",
  "Page Up",
  "Backspace",
  "Caps Lock",
  "Escape",
  "Esc",
  "Return",
  "Enter",
  "Space",
  "Tab",
  "Delete",
  "Home",
  "End",
  ...Array.from({ length: 20 }, (_, i) => `F${i + 1}`),
];

export function appendKeyToken(current: string, token: string): string {
  const trimmed = current.replace(/\s+$/, "");
  return trimmed ? `${trimmed} ${token}` : token;
}

export function formatKeyInput(value: string): string {
  const compact = value.replace(/\s+/g, "");
  if (value.includes(" ")) {
    const named = KEY_NAMES.find((name) => name.replace(/\s+/g, "").toLowerCase() === compact.toLowerCase());
    if (named) return named;
  }
  return value
    .replace(/\s*\+\s*/g, " + ")
    .replace(/\s+/g, " ")
    .trim();
}
