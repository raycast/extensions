const cache = new Map<string, string>();

export function glyphSource(char: string): string {
  const cached = cache.get(char);
  if (cached) {
    return cached;
  }
  const source = encodeGlyph(char);
  cache.set(char, source);
  return source;
}

function encodeGlyph(char: string): string {
  const escaped = char.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const size = 200;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
    `<rect width="${size}" height="${size}" fill="transparent"/>` +
    `<text x="${size / 2}" y="${size / 2}" fill="#000000" font-family="monospace" font-size="${size / 2}"` +
    ` text-anchor="middle" dominant-baseline="central">${escaped}</text>` +
    `</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}
