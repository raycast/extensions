// The keyboard, its colors and key names. Shared by the heat map and the PDF.

export type Counts = Record<string, number>;
type Cap = [key: string, legend: string, width: number];

const letters = (s: string): Cap[] => [...s].map((c) => [c, c.toUpperCase(), 1]);

// MacBook ANSI keyboard. Each row adds up to 14.5 units.
export const ROWS: Cap[][] = [
  [
    ["escape", "esc", 1],
    ...Array.from({ length: 12 }, (_, i): Cap => [`f${i + 1}`, `F${i + 1}`, 1]),
    ["hyper", "hyper", 1.5],
  ],
  [
    ["grave_accent_and_tilde", "`", 1],
    ...letters("1234567890"),
    ["hyphen", "-", 1],
    ["equal_sign", "=", 1],
    ["delete_or_backspace", "delete", 1.5],
  ],
  [
    ["tab", "tab", 1.5],
    ...letters("qwertyuiop"),
    ["open_bracket", "[", 1],
    ["close_bracket", "]", 1],
    ["backslash", "\\", 1],
  ],
  [
    ["caps_lock", "caps", 1.75],
    ...letters("asdfghjkl"),
    ["semicolon", ";", 1],
    ["quote", "'", 1],
    ["return_or_enter", "return", 1.75],
  ],
  [
    ["left_shift", "shift", 2.25],
    ...letters("zxcvbnm"),
    ["comma", ",", 1],
    ["period", ".", 1],
    ["slash", "/", 1],
    ["right_shift", "shift", 2.25],
  ],
  [
    ["fn", "fn", 1],
    ["left_control", "ctrl", 1],
    ["left_option", "opt", 1],
    ["left_command", "cmd", 1.25],
    ["spacebar", "space", 5],
    ["right_command", "cmd", 1.25],
    ["right_option", "opt", 1],
    ["left_arrow", "←", 1],
    ["up_arrow", "↑", 1],
    ["right_arrow", "→", 1],
  ],
];

// Symbols typed with Shift are counted on their own; the keyboard adds them to their key.
// prettier-ignore
export const SHIFTED: Record<string, string> = {
  "!": "1", "@": "2", "#": "3", $: "4", "%": "5", "^": "6", "&": "7", "*": "8", "(": "9", ")": "0",
  _: "hyphen", "+": "equal_sign", "{": "open_bracket", "}": "close_bracket", "|": "backslash",
  ":": "semicolon", '"': "quote", "<": "comma", ">": "period", "?": "slash", "~": "grave_accent_and_tilde",
};

// prettier-ignore
const NAMES: Record<string, string> = {
  spacebar: "Space", return_or_enter: "Return", delete_or_backspace: "Delete", hyphen: "-", equal_sign: "=",
  open_bracket: "[", close_bracket: "]", backslash: "\\", semicolon: ";", quote: "'",
  grave_accent_and_tilde: "`", comma: ",", period: ".", slash: "/", delete_forward: "Forward Delete",
  non_us_backslash: "Extra ISO Key", fn: "fn",
};

// prettier-ignore
const GLYPHS: Record<string, string> = {
  spacebar: "␣", return_or_enter: "↩", delete_or_backspace: "⌫", delete_forward: "⌦", escape: "⎋", tab: "⇥",
  caps_lock: "⇪", left_shift: "⇧", right_shift: "⇧", left_control: "⌃", right_control: "⌃", left_option: "⌥",
  right_option: "⌥", left_command: "⌘", right_command: "⌘", hyper: "✦", left_arrow: "←", right_arrow: "→",
  up_arrow: "↑", down_arrow: "↓", home: "↖", end: "↘", page_up: "⇞", page_down: "⇟",
};

export function keyName(k: string): string {
  if (NAMES[k]) return NAMES[k];
  if (k.length === 1 || /^f\d+$/.test(k)) return k.toUpperCase();
  return k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export const total = (counts: Counts) => Object.values(counts).reduce((a, b) => a + b, 0);

export function short(n: number): string {
  if (n < 1000) return String(Math.round(n));
  const [v, unit] = n >= 999_500 ? [n / 1e6, "M"] : [n / 1e3, "k"];
  return (v < 9.95 ? v.toFixed(1) : v.toFixed(0)).replace(/\.0$/, "") + unit;
}

export const full = (n: number) => Math.round(n).toLocaleString("en-US");

// --- color ---------------------------------------------------------------

export type RGB = [number, number, number];
export const hex = (s: string): RGB => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as RGB;
export const css = (c: RGB) => `rgb(${c.map(Math.round).join(",")})`;
export const mix = (a: RGB, b: RGB, f: number) => a.map((x, i) => x + (b[i] - x) * f) as RGB;

export const RAMP = ["#FBFAF0", "#DCF94C", "#93CB45", "#3F8A4C", "#134634"].map(hex);
export const INK = hex("#10261D");
export const CREAM = hex("#F3F1E8");
const EMPTY = hex("#E4E4DA");
const PAPER = "#EFEFE6";
const MUTED = "#4B5E54";
const LIME = "#DCF94C";
const SANS = "-apple-system, 'SF Pro Text', Inter, Helvetica, sans-serif";
const SERIF = "ui-serif, 'New York', Georgia, serif";

export function ramp(t: number): RGB {
  const x = Math.max(0, Math.min(1, t)) * (RAMP.length - 1);
  const i = Math.min(Math.floor(x), RAMP.length - 2);
  return mix(RAMP[i], RAMP[i + 1], x - i);
}

function luminance(c: RGB): number {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Dark or light text, whichever contrasts more with the fill. */
export function inkOn(c: RGB): RGB {
  const l = luminance(c) + 0.05;
  return (luminance(CREAM) + 0.05) / l > l / (luminance(INK) + 0.05) ? CREAM : INK;
}

const heat = (n: number, top: number) => (n ? ramp(Math.sqrt(n / top)) : EMPTY);

// --- drawing --------------------------------------------------------------

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&${{ "&": "amp", "<": "lt", ">": "gt", '"': "quot", "'": "#39" }[c]};`);

const dataUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

const SHINE = `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".24"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`;

function cap(x: number, y: number, w: number, h: number, fill: RGB, r: number, lip: number): string {
  const box = (dy: number, color: string) =>
    `<rect x="${x.toFixed(1)}" y="${(y + dy).toFixed(1)}" width="${w.toFixed(1)}" height="${(h - lip).toFixed(1)}" rx="${r}" fill="${color}"/>`;
  return box(lip, css(mix(fill, INK, 0.3))) + box(0, css(fill)) + box(0, "url(#s)");
}

export function onKeyboard(counts: Counts): Counts {
  const out: Counts = {};
  for (const [k, n] of Object.entries(counts)) out[SHIFTED[k] ?? k] = (out[SHIFTED[k] ?? k] ?? 0) + n;
  return out;
}

export function heatMapSvg(counts: Counts, when: string): string {
  const W = 720;
  const M = 22;
  const GAP = 4;
  const keys = onKeyboard(counts);
  const sum = total(keys);
  const top = Math.max(1, ...Object.values(keys));
  const unit = (W - 2 * M + GAP) / 14.5;
  const parts: string[] = [];
  const text = (x: number, y: number, s: string, size: number, fill: string, more = "") =>
    parts.push(
      `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" fill="${fill}" ${more}>${esc(s)}</text>`,
    );

  // Headline: the number gets the highlighter. textLength fixes its width, whatever font is used.
  const number = `${full(sum)} ${sum === 1 ? "key" : "keys"}`;
  const width = [...number].reduce((w, c) => w + (c === "," || c === " " ? 6 : 13), 0);
  parts.push(
    `<rect x="${M - 3}" y="31" width="${width + 7}" height="13" rx="4" fill="${LIME}" transform="rotate(-.6 ${M} 38)"/>`,
  );
  const serif = `font-family="${SERIF}" font-weight="700"`;
  text(M, 41, number, 25, css(INK), `${serif} textLength="${width}" lengthAdjust="spacingAndGlyphs"`);
  text(M + width + 9, 41, when, 25, css(INK), serif);

  const draw = (k: string, legend: string, x: number, y: number, w: number, h: number) => {
    const n = keys[k] ?? 0;
    const small = h < 30;
    const lip = small ? 2.5 : 4;
    const fill = heat(n, top);
    const ink = n ? css(inkOn(fill)) : MUTED;
    parts.push(cap(x, y, w, h, fill, small ? 5 : 7, lip));
    const mid = y + (h - lip) / 2 + 3;
    const one = legend.length === 1;
    if (small) text(x + 5.5, mid, legend, 8.5, ink, `font-weight="600"`);
    else text(x + 7, y + (one ? 15 : 13), legend, one ? 13 : 9.5, ink, `font-weight="600"`);
    if (n) text(x + w - 5, small ? mid : y + h - lip - 5, short(n), small ? 7.5 : 8.5, ink, `text-anchor="end"`);
  };

  let y = 58;
  ROWS.forEach((row, i) => {
    const h = i === 0 ? 25 : 41;
    let x = M;
    for (const [k, legend, w] of row) {
      const ww = w * unit - GAP;
      if (k === "up_arrow") {
        const half = (h - 2) / 2;
        draw(k, legend, x, y, ww, half);
        draw("down_arrow", "↓", x, y + half + 2, ww, half);
      } else draw(k, legend, x, y, ww, h);
      x += w * unit;
    }
    y += h + GAP;
  });

  y += 7; // legend, on the same square-root scale as the keys
  const stops = RAMP.map((c, i) => `<stop offset="${i / (RAMP.length - 1)}" stop-color="${css(c)}"/>`).join("");
  parts.push(
    `<linearGradient id="r">${stops}</linearGradient><rect x="${M}" y="${y}" width="180" height="8" rx="4" fill="url(#r)"/>`,
  );
  text(M, y + 20, "0", 8.5, MUTED);
  text(M + 180, y + 20, short(top), 8.5, MUTED, `text-anchor="end"`);
  if (top > 30) text(M + 90, y + 20, short(top / 4), 8.5, MUTED, `text-anchor="middle"`);
  text(M + 190, y + 8, "presses per key", 9, MUTED);
  const drawn = new Set([...ROWS.flat().map(([k]) => k), "down_arrow"]);
  const other = Object.entries(keys).reduce((s, [k, n]) => s + (drawn.has(k) ? 0 : n), 0);
  if (other) text(W - M, y + 8, `${full(other)} more on keys not drawn here`, 9, MUTED, `text-anchor="end"`);

  const H = y + 32;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${SANS}">${SHINE}<rect width="${W}" height="${H}" rx="14" fill="${PAPER}"/>${parts.join("")}</svg>`;
}

export const heatMapMarkdown = (counts: Counts, when: string) =>
  `![Keyboard heat map: ${full(total(counts))} keys ${when}](${dataUri(heatMapSvg(counts, when))})`;

/** A little keycap in the key's heat color, for list rows. */
export function keycapSvg(k: string, n: number, top: number): string {
  const fill = heat(n, top);
  const label = GLYPHS[k] ?? keyName(k);
  const size = label.length === 1 ? 34 : label.length === 2 ? 26 : 19;
  const shown = label.length > 3 ? label.slice(0, 3) : label;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">${SHINE}${cap(3, 3, 58, 58, fill, 13, 6)}<text x="32" y="${29 + size * 0.36}" font-family="${SANS}" font-weight="600" font-size="${size}" text-anchor="middle" fill="${css(inkOn(fill))}">${esc(shown)}</text></svg>`;
}

export const keycap = (k: string, n: number, top: number) => dataUri(keycapSvg(k, n, top));
