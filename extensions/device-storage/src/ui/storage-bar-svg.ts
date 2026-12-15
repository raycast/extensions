import { formatBytes } from "../storage/format";
import { CATEGORY_ORDER, StorageCategory, StorageCategoryId, StorageSnapshot, UnitSystem } from "../storage/types";

interface ThemePalette {
  cardBg: string;
  cardBorder: string;
  titleText: string;
  subtitleText: string;
  trackBg: string;
  divider: string;
  legendText: string;
}

const DARK_PALETTE: ThemePalette = {
  cardBg: "#1E1E1E",
  cardBorder: "#333336",
  titleText: "#F5F5F7",
  subtitleText: "#A1A1A6",
  trackBg: "#3A3A3C",
  divider: "#1E1E1E",
  legendText: "#D1D1D6",
};

const LIGHT_PALETTE: ThemePalette = {
  cardBg: "#FFFFFF",
  cardBorder: "#E5E5EA",
  titleText: "#1D1D1F",
  subtitleText: "#6E6E73",
  trackBg: "#E5E5EA",
  divider: "#FFFFFF",
  legendText: "#3A3A3C",
};

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

interface BarSegment {
  category: StorageCategory;
  x: number;
  width: number;
}

function computeBarSegments(
  categories: StorageCategory[],
  totalBytes: number,
  usedBytes: number,
  barX: number,
  barWidth: number,
): BarSegment[] {
  if (totalBytes <= 0 || usedBytes <= 0) {
    return [];
  }

  const ordered = CATEGORY_ORDER.map((id) => categories.find((c) => c.id === id)).filter(
    (c): c is StorageCategory => c !== undefined && c.bytes > 0,
  );

  if (ordered.length === 0) {
    return [];
  }

  const maxUsedPx = Math.min(barWidth, Math.max(2, (usedBytes / totalBytes) * barWidth));
  const minWidth = 2;

  const widths = ordered.map((cat) => Math.max(minWidth, (cat.bytes / totalBytes) * barWidth));
  const totalWidth = widths.reduce((sum, w) => sum + w, 0);

  if (totalWidth > maxUsedPx) {
    const fixedMinSum = ordered.length * minWidth;
    if (fixedMinSum >= maxUsedPx) {
      const uniform = maxUsedPx / ordered.length;
      widths.fill(uniform);
    } else {
      const excessPool = totalWidth - fixedMinSum;
      const availablePool = maxUsedPx - fixedMinSum;
      const scale = excessPool > 0 ? availablePool / excessPool : 1;
      for (let i = 0; i < widths.length; i++) {
        widths[i] = minWidth + (widths[i] - minWidth) * scale;
      }
    }
  }

  const segments: BarSegment[] = [];
  let cursor = barX;
  for (let i = 0; i < ordered.length; i++) {
    const w = widths[i];
    segments.push({
      category: ordered[i],
      x: cursor,
      width: w,
    });
    cursor += w;
  }

  return segments;
}

interface LegendItem {
  id: StorageCategoryId;
  label: string;
  color: string;
}

function layoutLegendRows(items: LegendItem[], startX: number, maxX: number): Array<Array<LegendItem & { x: number }>> {
  const rows: Array<Array<LegendItem & { x: number }>> = [];
  let currentRow: Array<LegendItem & { x: number }> = [];
  let cursorX = startX;

  for (const item of items) {
    const estimatedWidth = Math.ceil(item.label.length * 6.5) + 26;
    if (currentRow.length > 0 && cursorX + estimatedWidth > maxX) {
      rows.push(currentRow);
      currentRow = [];
      cursorX = startX;
    }
    currentRow.push({ ...item, x: cursorX });
    cursorX += estimatedWidth;
  }

  if (currentRow.length > 0) {
    rows.push(currentRow);
  }

  return rows;
}

export function buildStorageBarSvg(
  snapshot: StorageSnapshot,
  appearance: "dark" | "light",
  unitSystem: UnitSystem,
  isScanning: boolean,
  highlightedCategoryId?: StorageCategoryId | null,
): string {
  const palette = appearance === "light" ? LIGHT_PALETTE : DARK_PALETTE;
  const width = 440;
  const paddingX = 16;
  const barWidth = width - paddingX * 2;
  const barY = 50;
  const barHeight = 26;

  const { volume, categories, platform, categoriesComplete } = snapshot;

  const usedText = formatBytes(volume.usedBytes, unitSystem, platform);
  const totalText = formatBytes(volume.totalBytes, unitSystem, platform);
  const usageLabel = `${usedText} of ${totalText} used`;

  const segments = computeBarSegments(categories, volume.totalBytes, volume.usedBytes, paddingX, barWidth);
  const highlightedSegment = highlightedCategoryId
    ? (segments.find((s) => s.category.id === highlightedCategoryId) ?? null)
    : null;
  const hasHighlight = highlightedSegment !== null;

  const visibleLegendCategories = CATEGORY_ORDER.map((id) => categories.find((c) => c.id === id)).filter(
    (c): c is StorageCategory => c !== undefined && c.bytes > 0,
  );

  const legendItems: LegendItem[] = visibleLegendCategories.map((c) => ({
    id: c.id,
    label: c.label,
    color: c.hexColor,
  }));

  const legendRows = layoutLegendRows(legendItems, paddingX, width - paddingX);
  const showScanningNote = !categoriesComplete && isScanning;
  const rowCount = Math.max(1, legendRows.length + (showScanningNote && legendRows.length > 0 ? 1 : 0));
  const svgHeight = 96 + rowCount * 20;

  const segmentRects = segments
    .map((seg) => {
      const x = seg.x.toFixed(2);
      const w = seg.width.toFixed(2);
      const opacity = hasHighlight ? (seg.category.id === highlightedCategoryId ? "1" : "0.28") : "1";
      return `<rect x="${x}" y="${barY}" width="${w}" height="${barHeight}" fill="${seg.category.hexColor}" opacity="${opacity}" />`;
    })
    .join("");

  const dividerLines = segments
    .slice(1)
    .map((seg) => {
      const x = seg.x.toFixed(2);
      return `<line x1="${x}" y1="${barY}" x2="${x}" y2="${barY + barHeight}" stroke="${palette.divider}" stroke-width="1.5" />`;
    })
    .join("");

  let pointerSvg = "";
  if (highlightedSegment) {
    const rawCenter = highlightedSegment.x + highlightedSegment.width / 2;
    const cx = Math.max(paddingX + 6, Math.min(paddingX + barWidth - 6, rawCenter));
    const leftX = (cx - 4.5).toFixed(2);
    const rightX = (cx + 4.5).toFixed(2);
    const centerX = cx.toFixed(2);
    pointerSvg = `<polygon points="${leftX},40 ${rightX},40 ${centerX},47" fill="${highlightedSegment.category.hexColor}" />`;
  }

  const legendSvg = legendRows
    .map((row, rowIndex) => {
      const cy = 98 + rowIndex * 20;
      const textY = cy + 4;
      return row
        .map((item) => {
          const isSelected = hasHighlight && item.id === highlightedCategoryId;
          const opacity = hasHighlight ? (isSelected ? "1" : "0.45") : "1";
          const fontWeight = isSelected ? "600" : "400";
          const textFill = isSelected ? palette.titleText : palette.legendText;
          return (
            `<g opacity="${opacity}">` +
            `<circle cx="${item.x + 4}" cy="${cy}" r="4" fill="${item.color}" />` +
            `<text x="${item.x + 12}" y="${textY}" font-size="11" font-weight="${fontWeight}" fill="${textFill}">${escapeXml(item.label)}</text>` +
            `</g>`
          );
        })
        .join("");
    })
    .join("");

  const scanningNoteSvg = showScanningNote
    ? `<text x="${paddingX}" y="${102 + legendRows.length * 20}" font-size="10.5" font-style="italic" fill="${palette.subtitleText}">Calculating storage categories...</text>`
    : "";

  const fontFamily =
    '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${svgHeight}" viewBox="0 0 ${width} ${svgHeight}">
  <defs>
    <clipPath id="storage-bar-clip">
      <rect x="${paddingX}" y="${barY}" width="${barWidth}" height="${barHeight}" rx="6" ry="6" />
    </clipPath>
  </defs>
  <g font-family='${fontFamily}'>
    <rect x="0.5" y="0.5" width="${width - 1}" height="${svgHeight - 1}" rx="12" ry="12" fill="${palette.cardBg}" stroke="${palette.cardBorder}" stroke-width="1" />
    <text x="${paddingX}" y="29" font-size="13.5" font-weight="600" fill="${palette.titleText}">${escapeXml(volume.name)}</text>
    <text x="${width - paddingX}" y="29" text-anchor="end" font-size="12" font-weight="400" fill="${palette.subtitleText}">${escapeXml(usageLabel)}</text>
    ${pointerSvg}
    <rect x="${paddingX}" y="${barY}" width="${barWidth}" height="${barHeight}" rx="6" ry="6" fill="${palette.trackBg}" />
    <g clip-path="url(#storage-bar-clip)">
      ${segmentRects}
      ${dividerLines}
    </g>
    ${legendSvg}
    ${scanningNoteSvg}
  </g>
</svg>`;
}

export function buildStorageBarSvgDataUri(
  snapshot: StorageSnapshot,
  appearance: "dark" | "light",
  unitSystem: UnitSystem,
  isScanning: boolean,
  highlightedCategoryId?: StorageCategoryId | null,
): string {
  const svg = buildStorageBarSvg(snapshot, appearance, unitSystem, isScanning, highlightedCategoryId);
  const encoded = Buffer.from(svg, "utf8").toString("base64");
  return `data:image/svg+xml;base64,${encoded}`;
}
