import { formatPercent, type YearProgressMetrics } from "./date-progress";

export interface ThemedSvgSource {
  light: string;
  dark: string;
}

export type DetailGridMode = "365" | "144";

function toSvgDataUri(svg: string): string {
  const base64 = Buffer.from(svg, "utf8").toString("base64");
  return `data:image/svg+xml;base64,${base64}`;
}

function buildMiniMatrixSvg(
  fraction: number,
  cols: number,
  rows: number,
  filledColor: string,
  emptyColor: string,
): string {
  const total = cols * rows;
  const clamped = Math.max(0, Math.min(1, fraction));
  const filled = clamped >= 1 ? total : Math.min(total - 1, Math.max(1, Math.round(clamped * total)));

  const size = 64;
  const pad = 10;
  const stepX = cols > 1 ? (size - pad * 2) / (cols - 1) : 0;
  const stepY = rows > 1 ? (size - pad * 2) / (rows - 1) : 0;
  const radius = cols >= 4 ? 4.4 : 7.5;

  const circles: string[] = [];
  let index = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = (pad + c * stepX).toFixed(1);
      const cy = (pad + r * stepY).toFixed(1);
      const color = index < filled ? filledColor : emptyColor;
      circles.push(`<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${color}"/>`);
      index++;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${circles.join("")}</svg>`;
}

export function buildMiniDotMatrixIcon(fraction: number): ThemedSvgSource {
  return {
    light: toSvgDataUri(buildMiniMatrixSvg(fraction, 4, 4, "#111113", "#C7C7CC")),
    dark: toSvgDataUri(buildMiniMatrixSvg(fraction, 4, 4, "#F5F5F7", "#48484A")),
  };
}

function buildQuarterSvg(
  quarter: 1 | 2 | 3 | 4,
  filledColor: string,
  currentColor: string,
  emptyColor: string,
): string {
  const size = 64;
  const coords = [
    [20, 20],
    [44, 20],
    [20, 44],
    [44, 44],
  ] as const;

  const circles = coords.map(([cx, cy], idx) => {
    const q = idx + 1;
    const color = q < quarter ? filledColor : q === quarter ? currentColor : emptyColor;
    return `<circle cx="${cx}" cy="${cy}" r="9" fill="${color}"/>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${circles.join("")}</svg>`;
}

export function buildQuarterDotIcon(quarter: 1 | 2 | 3 | 4): ThemedSvgSource {
  return {
    light: toSvgDataUri(buildQuarterSvg(quarter, "#111113", "#E85D04", "#C7C7CC")),
    dark: toSvgDataUri(buildQuarterSvg(quarter, "#F5F5F7", "#FF8A3D", "#48484A")),
  };
}

export function buildFullDotMatrixSvgDataUri(
  metrics: YearProgressMetrics,
  options: {
    mode: DetailGridMode;
    appearance: "light" | "dark";
    decimalPlaces: 0 | 1;
  },
): string {
  const isDark = options.appearance === "dark";
  const bg = isDark ? "#1C1C1E" : "#FFFFFF";
  const border = isDark ? "#2C2C2E" : "#E5E5EA";
  const titleColor = isDark ? "#F5F5F7" : "#111113";
  const filledColor = isDark ? "#F5F5F7" : "#111113";
  const todayColor = isDark ? "#FF8A3D" : "#E85D04";
  const emptyColor = isDark ? "#3A3A3C" : "#D4D4D8";

  // Raycast scales the image to the detail column's width. Keep both modes
  // within the same landscape frame so the last row clears the action bar.
  const width = 560;
  const height = 380;
  const padX = 40;
  const headerY = 43;
  const gridTop = 70;
  const gridBottom = height - 30;
  const percentText = formatPercent(metrics.yearFraction, options.decimalPlaces);

  const isDaily = options.mode === "365";
  const cols = isDaily ? 25 : 12;
  const totalDots = isDaily ? metrics.totalDays : 144;
  const rows = Math.ceil(totalDots / cols);
  const filledCount = isDaily
    ? metrics.dayOfYear
    : metrics.yearFraction >= 1
      ? totalDots
      : Math.min(totalDots - 1, Math.max(1, Math.round(metrics.yearFraction * totalDots)));

  const step = Math.min((width - padX * 2) / (cols - 1), (gridBottom - gridTop) / (rows - 1));
  const gridLeft = (width - (cols - 1) * step) / 2;
  const radius = (step * 0.3).toFixed(1);

  const dots: string[] = [];
  for (let i = 0; i < totalDots; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const cx = (gridLeft + c * step).toFixed(1);
    const cy = (gridTop + r * step).toFixed(1);

    let fill = emptyColor;
    if (i < filledCount - 1) {
      fill = filledColor;
    } else if (i === filledCount - 1) {
      fill = isDaily ? todayColor : filledColor;
    }

    dots.push(`<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${fill}"/>`);
  }

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="28" fill="${bg}" stroke="${border}" stroke-width="1.5"/>`,
    `<text x="${padX}" y="${headerY}" font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif" font-size="24" font-weight="600" fill="${titleColor}">${metrics.year}</text>`,
    `<text x="${width - padX}" y="${headerY}" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif" font-size="24" font-weight="600" fill="${titleColor}">${percentText}</text>`,
    dots.join(""),
    `</svg>`,
  ].join("");

  return toSvgDataUri(svg);
}
