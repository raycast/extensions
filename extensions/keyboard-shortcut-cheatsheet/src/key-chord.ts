const modifiers = new Map<string, number>([
  ["⌃", 18],
  ["ctrl", 18],
  ["control", 18],
  ["⌥", 19],
  ["alt", 19],
  ["opt", 19],
  ["option", 19],
  ["⇧", 17],
  ["shift", 17],
  ["⌘", 20],
  ["cmd", 20],
  ["command", 20],
]);
const codes = new Map<string, number>([
  ["space", 49],
  ["tab", 48],
  ["⇥", 48],
  ["return", 36],
  ["enter", 36],
  ["↩", 36],
  ["delete", 51],
  ["backspace", 51],
  ["⌫", 51],
  ["forward delete", 117],
  ["⌦", 117],
  ["esc", 53],
  ["escape", 53],
  ["⎋", 53],
  ["left", 123],
  ["←", 123],
  ["right", 124],
  ["→", 124],
  ["down", 125],
  ["↓", 125],
  ["up", 126],
  ["↑", 126],
  ["home", 115],
  ["end", 119],
  ["page up", 116],
  ["page down", 121],
]);
[122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111, 105, 107, 113, 106, 64, 79, 80, 90].forEach((code, i) =>
  codes.set(`f${i + 1}`, code)
);

// Only accept a single chord: free-form notes and multi-step sequences stay editable.
export function parseKeyChord(keys: string) {
  let rest = keys.trim().toLowerCase();
  let flags = 0;
  while (rest) {
    const match =
      /^([⌃⌥⇧⌘]|control\b|ctrl\b|option\b|opt\b|alt\b|shift\b|cmd\b|command\b|hyper\b)\s*(?:\+\s*(?=.)|)/.exec(rest);
    if (!match) break;
    flags |= match[1] === "hyper" ? 0x1e0000 : 1 << modifiers.get(match[1])!;
    rest = rest.slice(match[0].length);
  }
  const code = codes.get(rest);
  if (code !== undefined) return { flags, code };
  if (/^[\x21-\x7e]$/.test(rest)) return { flags, character: rest };
}
