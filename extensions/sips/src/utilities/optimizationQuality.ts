export function validateQuality(value: number): number {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new Error("Quality must be a number from 0 to 100.");
  }
  return value;
}

export function parseQuality(input?: string): number | undefined {
  const text = input?.trim();
  if (!text) return undefined;
  return validateQuality(/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) ? Number(text) : NaN);
}

// Preflight the entire selection before writing any output.
export function batchQualities(paths: string[], quality: number | undefined, lossless: boolean) {
  const value = validateQuality(quality === undefined ? 50 : quality);
  const qualities = paths.map((file) => {
    const extension = file.split(".").pop()?.toLowerCase() ?? "";
    if (extension === "pdf") throw new Error("PDF optimization is not supported.");
    if (["tif", "tiff", "png", "gif", "bmp", "tga", "svg"].includes(extension)) return undefined;
    if (lossless && ["webp", "avif"].includes(extension)) return undefined;
    return value;
  });
  if (quality !== undefined && paths.length && qualities.every((q) => q === undefined)) {
    throw new Error("Leave Quality blank for lossless images and SVG.");
  }
  return qualities;
}
