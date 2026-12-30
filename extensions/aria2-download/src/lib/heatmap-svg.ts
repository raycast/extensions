export type Appearance = "light" | "dark";

const DARK = {
  missing: "#2B313D",
  mid: "#F5B84B",
  complete: "#35D07F",
};

const LIGHT = {
  missing: "#E4E7EC",
  mid: "#E09A17",
  complete: "#2BB673",
};

function parseHex(color: string): [number, number, number] {
  const normalized = color.replace("#", "");
  return [
    Number.parseInt(normalized.slice(0, 2), 16),
    Number.parseInt(normalized.slice(2, 4), 16),
    Number.parseInt(normalized.slice(4, 6), 16),
  ];
}

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
}

function mix(from: string, to: string, ratio: number): string {
  const a = parseHex(from);
  const b = parseHex(to);
  const clamped = Math.max(0, Math.min(1, ratio));
  return toHex([
    a[0] + (b[0] - a[0]) * clamped,
    a[1] + (b[1] - a[1]) * clamped,
    a[2] + (b[2] - a[2]) * clamped,
  ]);
}

export function colorForFraction(
  fraction: number,
  appearance: Appearance,
): string {
  const palette = appearance === "light" ? LIGHT : DARK;
  const clamped = Math.max(0, Math.min(1, fraction));
  if (clamped <= 0) return palette.missing;
  if (clamped >= 1) return palette.complete;
  if (clamped < 0.5) return mix(palette.missing, palette.mid, clamped / 0.5);
  return mix(palette.mid, palette.complete, (clamped - 0.5) / 0.5);
}
