export interface HerdrKeys {
  prefix: string;
  goto: string;
}

function firstString(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const strings = [...value.matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g)].map((match) => match[1] ?? match[2]);
  return strings.find((item) => item.trim().length > 0);
}

/** Read the keybinding used to open Herdr's navigator. */
export function parseHerdrKeys(toml: string): HerdrKeys {
  const section = toml.match(/^[\t ]*\[keys\][\t ]*\r?$([\s\S]*?)(?=^[\t ]*\[|\s*$)/m)?.[1] ?? "";
  const read = (name: string) =>
    firstString(section.match(new RegExp(`^[\\t ]*${name}[\\t ]*=[\\t ]*(.+)$`, "m"))?.[1]);
  return {
    prefix: read("prefix") ?? "ctrl+b",
    goto: read("goto") ?? "prefix+g",
  };
}

const NAMED_KEYS: Record<string, string> = {
  esc: "escape",
  return: "enter",
  enter: "enter",
  tab: "tab",
  space: "space",
  backspace: "backspace",
  up: "up",
  down: "down",
  left: "left",
  right: "right",
  home: "home",
  end: "end",
  pageup: "page_up",
  pagedown: "page_down",
  minus: "-",
  plus: "+",
  comma: ",",
  period: ".",
  slash: "/",
  backslash: "\\",
  semicolon: ";",
  quote: "'",
  backtick: "`",
  leftbracket: "[",
  rightbracket: "]",
};

function kittyKey(key: string): string | undefined {
  const lower = key.toLowerCase();
  if (NAMED_KEYS[lower]) return NAMED_KEYS[lower];
  if (/^[a-z0-9]$/.test(lower)) return lower;
  if (/^f\d{1,2}$/.test(lower)) return lower;
  return undefined;
}

/**
 * Convert a Herdr keybinding to kitty `send-key` arguments. `prefix+x` is two
 * key presses; a direct binding is one. Unsupported bindings return undefined
 * so the caller can leave the TUI alone.
 */
export function kittyKeySequence(binding: string, prefix: string): string[] | undefined {
  const resolve = (value: string): string[] | undefined => {
    const parts = value.split("+").filter(Boolean);
    if (parts.length === 0) return undefined;
    const key = kittyKey(parts[parts.length - 1]);
    if (!key) return undefined;
    const modifiers = parts.slice(0, -1).map((part) => part.toLowerCase());
    if (modifiers.some((modifier) => !["ctrl", "alt", "shift", "cmd", "super"].includes(modifier))) {
      return undefined;
    }
    return [[...modifiers, key].join("+")];
  };

  if (binding.startsWith("prefix+")) {
    const prefixKeys = resolve(prefix);
    const suffix = resolve(binding.slice("prefix+".length));
    if (!prefixKeys || !suffix) return undefined;
    return [...prefixKeys, ...suffix];
  }
  return resolve(binding);
}

export interface NavigatorRow {
  kind: "machine" | "workspace" | "pane";
  label: string;
}

export interface NavigatorModel {
  rows: NavigatorRow[];
  /** Herdr's default selection: first pane, else first row. */
  defaultSelectedIndex?: number;
  /** The unique row for the endpoint the caller wants to activate. */
  targetIndex?: number;
}

function panelGeometry(screen: string): { lines: string[]; top: number; left: number; right: number } | undefined {
  const lines = screen.split("\n").map((line) => line.replace(/\r$/, ""));
  const top = lines.findIndex((line) => line.includes("┌─ Go to "));
  if (top < 0) return undefined;
  const left = lines[top].indexOf("┌");
  const right = lines[top].indexOf("┐", left + 1);
  if (left < 0 || right < 0) return undefined;
  return { lines, top, left, right };
}

/**
 * Read the rows Herdr's navigator is actually drawing. The screen is the
 * authority: reconstructing the list from snapshots can disagree with the
 * TUI's cached endpoint state. In a federated navigator machine rows have one
 * leading space, workspace rows three, and pane rows three plus a connector.
 */
export function parseNavigatorScreen(screen: string, targetLabel: string): NavigatorModel {
  const geometry = panelGeometry(screen);
  const rows: NavigatorRow[] = [];
  if (geometry) {
    const { lines, top, left, right } = geometry;
    // The panel has four fixed footer lines. Herdr's sidebar can overwrite the
    // left corner of the bottom border, so find it by the intact right corner.
    let bottom = top + Math.min(42, lines.length - top - 1) - 1;
    for (let index = top + 3; index < lines.length; index += 1) {
      if ((lines[index] ?? "").includes("┘")) {
        bottom = index;
        break;
      }
    }
    for (let index = top + 3; index <= bottom - 4; index += 1) {
      const line = lines[index] ?? "";
      if (line.length <= left + 1) continue;
      // The right border may be one column farther out than the top border in
      // narrow/oddly resized panels, so strip it defensively.
      const raw = line.slice(left + 1, Math.min(right + 1, line.length)).replace(/\s*│\s*$/, "");
      const row = parseNavigatorRow(raw);
      if (row) rows.push({ ...row, label: row.label || raw.trim() });
    }
  }
  const firstPane = rows.findIndex((row) => row.kind === "pane");
  const matches = rows
    .map((row, index) => (row.kind === "machine" && row.label === targetLabel ? index : -1))
    .filter((index) => index >= 0);
  return {
    rows,
    defaultSelectedIndex: firstPane >= 0 ? firstPane : rows.length > 0 ? 0 : undefined,
    // Duplicate labels are ambiguous: do not guess which endpoint to activate.
    targetIndex: matches.length === 1 ? matches[0] : undefined,
  };
}

/**
 * Machine rows render `label` then a right-aligned status badge. Herdr paints
 * the badge at the far right, so strip it from the end rather than splitting on
 * spaces: labels may contain single or repeated spaces.
 */
function stripMachineStatus(label: string): string {
  return label.replace(/\s+(?:●|◐|!|·)(?:\s+(?:online|connecting|reconnecting|attention|disabled))?\s*$/, "").trim();
}

function parseNavigatorRow(content: string): NavigatorRow | undefined {
  if (!content.trim()) return undefined;
  if (/^ {3}[├└]─/.test(content)) {
    // Pane rows render `connector + status + label`, then right-aligned agent
    // and status columns. The label is the text before the column gap.
    const label = content
      .slice(3)
      .replace(/^[├└]─\s?/, "")
      .split(/\s{2,}/)[0]
      .trim();
    return { kind: "pane", label };
  }
  if (/^ {3}\S/.test(content)) {
    return {
      kind: "workspace",
      label: content
        .slice(3)
        .split(/\s{2,}/)[0]
        .trim(),
    };
  }
  if (/^ \S/.test(content)) {
    return { kind: "machine", label: stripMachineStatus(content.slice(1)) };
  }
  return undefined;
}

/** Up/down keypresses from Herdr's default selection to the target row. */
export function navigatorMovement(model: NavigatorModel): { direction: "up" | "down"; count: number } | undefined {
  if (model.defaultSelectedIndex === undefined || model.targetIndex === undefined) return undefined;
  const delta = model.targetIndex - model.defaultSelectedIndex;
  if (delta === 0) return { direction: "down", count: 0 };
  return { direction: delta > 0 ? "down" : "up", count: Math.abs(delta) };
}

function searchLine(screen: string): string | undefined {
  const geometry = panelGeometry(screen);
  if (!geometry) return undefined;
  return geometry.lines[geometry.top + 1];
}

/** Herdr's navigator shows a distinct footer while search is focused. */
export function navigatorSearchFocused(screen: string): boolean {
  return screen.includes("search type · move");
}

/** Whether the navigator's search line shows the query we just typed. */
export function navigatorShowsQuery(screen: string, query: string): boolean {
  const line = searchLine(screen);
  return line?.includes(` / ${query}`) ?? false;
}
