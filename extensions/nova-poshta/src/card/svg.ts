import { CARD_WIDTHS } from "./font-widths";

// SVG images have no automatic text wrapping, so text is measured here
export function textWidth(value: string, size: number, bold = false): number {
  const units = [...value].reduce((sum, char) => sum + (CARD_WIDTHS[char]?.[bold ? 1 : 0] ?? 0.7), 0);
  // A small margin for differences between renderers
  return units * size * 1.02;
}

export function wrap(value: string, size: number, maxWidth: number, maxLines: number, bold = false): string[] {
  const lines: string[] = [];
  let current = "";

  for (const word of value.split(/\s+/).filter(Boolean)) {
    const next = current ? `${current} ${word}` : word;
    if (!current || textWidth(next, size, bold) <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  const visible = lines.slice(0, maxLines);
  return visible.map((text, index) => {
    const isCut = index === visible.length - 1 && lines.length > maxLines;
    if (!isCut && textWidth(text, size, bold) <= maxWidth) return text;
    let short = isCut ? lines.slice(index).join(" ") : text;
    while (short && textWidth(`${short}…`, size, bold) > maxWidth) short = short.slice(0, -1);
    return `${short.trimEnd()}…`;
  });
}

export function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

interface TextStyle {
  size: number;
  color: string;
  bold?: boolean;
  spacing?: number;
  length?: number;
  weight?: number;
}

export function text(
  x: number,
  y: number,
  value: string,
  { size, color, bold, spacing, length, weight }: TextStyle,
): string {
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" font-weight="${weight ?? (bold ? 700 : 400)}"${
    spacing ? ` letter-spacing="${spacing}"` : ""
  }${length ? ` textLength="${length}"` : ""}>${escapeXml(value)}</text>`;
}

export function rect(x: number, y: number, width: number, height: number, radius: number, fill: string, opacity = 1) {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="${fill}" fill-opacity="${opacity}"/>`;
}
