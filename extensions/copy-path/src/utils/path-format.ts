export const formatHomePath = (path: string, useTilde: boolean, home: string) =>
  useTilde && (path === home || path.startsWith(home + "/")) ? "~" + path.slice(home.length) : path;

// Raycast's HUD uses a proportional font. Approximate its available text
// width in points, leaving room for rounding and differences between fonts.
const HUD_WIDTH = 455;
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function widthOf(char: string): number {
  if (char.length > 1) return 19;
  if (" ijlI.:;,!'/\\|".includes(char)) return 5;
  if ("frt()[]{}".includes(char)) return 6;
  if ("WMm%@…".includes(char)) return 15;
  if ("wDGHNOQU".includes(char)) return 12;
  if (/[a-z_-]/.test(char)) return 9;
  return char.charCodeAt(0) < 128 ? 10.5 : 16;
}

function width(text: string) {
  let total = 0;
  for (const char of text) total += widthOf(char);
  return total;
}

function fitMiddle(text: string, budget: number, tailWidth = budget * 0.35) {
  if (width(text) <= budget) return text;
  const chars = Array.from(graphemes.segment(text), ({ segment }) => segment);
  let end = chars.length;
  let remaining = budget - widthOf("…");
  while (end > 0) {
    const size = widthOf(chars[end - 1]);
    if (size > remaining || size > tailWidth) break;
    tailWidth -= size;
    remaining -= size;
    end--;
  }
  let start = 0;
  while (start < end && widthOf(chars[start]) <= remaining) remaining -= widthOf(chars[start++]);
  return chars.slice(0, start).join("") + "…" + chars.slice(end).join("");
}

function formatItemHUD(path: string, total: number, icon: string, isURL = false) {
  const count = total > 1 ? ` (+${total - 1})` : "";
  const budget = HUD_WIDTH - width(icon + count);
  if (isURL) return icon + fitMiddle(path, budget) + count;
  if (width(path) <= budget) return icon + path + count;

  // Keep the filename intact when a long directory is the reason it doesn't fit.
  const slash = path.lastIndexOf("/");
  const filename = path.slice(slash + 1);
  const directory = path.slice(0, slash + 1);
  const nameWidth = width(filename);
  if (nameWidth <= budget * 0.65) return icon + fitMiddle(path, budget, width("/" + filename)) + count;

  const folder = fitMiddle(directory, budget * 0.57);
  const available = budget - width(folder);
  const dot = filename.lastIndexOf(".");
  const extension = dot > 0 ? width(filename.slice(dot)) : 0;
  const tail = Math.max(available * 0.35, Math.min(extension, available * 0.6));
  return icon + folder + fitMiddle(filename, available, tail) + count;
}

export const formatPathHUD = (paths: string[], singleEmoji: string, showEmoji = true) => {
  if (!paths.length) return "";
  const icon = showEmoji ? (paths.length > 1 ? "📑" : singleEmoji) + " " : "";
  return formatItemHUD(paths[0], paths.length, icon);
};

export const formatPathSubtitle = (first: string, total: number) =>
  total > 1 ? formatItemHUD(first, total, "") : first;

export const formatURLHUD = (content: string, showEmoji: boolean, title = "") => {
  const icon = showEmoji ? "🔗 " : "";
  const lines = content.split(/\r?\n/);
  // A page title followed by its URL is still a single item.
  const multiple = lines.length > 1 && lines.every((line) => /^https?:\/\/\S+$/i.test(line) && URL.canParse(line));
  return multiple ? formatItemHUD(lines[0], lines.length, icon, true) : formatItemHUD(title + content, 1, icon, true);
};
