export type QuotaStyle = "rings" | "nested";

export function quotaWarning(left: number) {
  return left <= 10 ? "red" : left <= 25 ? "orange" : undefined;
}

const palette = {
  dark: { red: "#ff777d", orange: "#ffb160", first: "#7dcafb", second: "#baa5ff" },
  light: { red: "#cb2939", orange: "#b75700", first: "#0075bf", second: "#7650ca" },
};

export function meterColor(left: number, index: number, appearance: keyof typeof palette, colors?: string[]) {
  const warning = quotaWarning(left);
  if (warning) return palette[appearance][warning];
  const custom = colors?.[index];
  return custom && /^#[0-9a-f]{6}$/i.test(custom) ? custom : palette[appearance][index === 0 ? "first" : "second"];
}

const track = "#898992";

function ring(left: number, color: string, radius: number, width: number) {
  const circle = `cx="16" cy="16" r="${radius}" fill="none" stroke-width="${width}"`;
  const base = `<circle ${circle} stroke="${track}" opacity=".38"/>`;
  if (left === 0) return base;
  if (left === 100) return `<circle ${circle} stroke="${color}"/>`;
  const length = (2 * Math.PI * radius * left) / 100;
  return base + `<circle ${circle} stroke="${color}" transform="rotate(-90 16 16)" stroke-dasharray="${length} 100"/>`;
}

export function quotaMeters(style: QuotaStyle, values: number[], appearance: keyof typeof palette, colors?: string[]) {
  const meters = values.map((left, i) => {
    const color = meterColor(left, i, appearance, colors);
    return style === "nested" ? ring(left, color, i === 0 ? 13.5 : 7, 4) : ring(left, color, 12.5, 5);
  });
  const icons = style === "nested" && meters.length ? [meters.join("")] : meters;
  return icons.map(encode);
}

// Quotas change rarely compared with re-renders. Encode each distinct ring once.
const encoded = new Map<string, string>();

function encode(body: string) {
  let image = encoded.get(body);
  if (image === undefined) {
    if (encoded.size >= 500) encoded.clear();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32">${body}</svg>`;
    image = "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
    encoded.set(body, image);
  }
  return image;
}
