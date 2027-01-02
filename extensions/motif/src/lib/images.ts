import fs from "node:fs";
import { pathToFileURL } from "node:url";

/**
 * Markdown for a local image, as large as fits in `box`. Raycast sizes images
 * in Markdown by height alone, so the height comes from the image's own shape:
 * a wide clip fills the width, and a tall one stops at the box's height.
 */
export function imageMarkdown(file: string | null, box = { width: 520, height: 300 }): string {
  if (!file) return "";
  const size = imageSize(file);
  const height = size ? Math.min(box.height, Math.round((box.width * size.height) / size.width)) : box.height;
  // Parentheses are legal in a file URL and would end the Markdown link.
  const url = pathToFileURL(file).href.replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"));
  return `![](${url}?raycast-height=${height})`;
}

/** Reads a GIF's or PNG's header. Null for other files, and for missing ones. */
export function imageSize(file: string): { width: number; height: number } | null {
  const header = Buffer.alloc(24);
  try {
    const fd = fs.openSync(file, "r");
    try {
      fs.readSync(fd, header, 0, header.length, 0);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
  const size =
    header.toString("latin1", 0, 3) === "GIF"
      ? { width: header.readUInt16LE(6), height: header.readUInt16LE(8) }
      : header.toString("latin1", 1, 4) === "PNG"
        ? { width: header.readUInt32BE(16), height: header.readUInt32BE(20) }
        : null;
  return size?.width && size.height ? size : null;
}
