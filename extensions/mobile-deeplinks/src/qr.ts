import { createHash } from "node:crypto";
import { access, mkdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import QRCode from "qrcode";

export interface GeneratedQrCode {
  filePath: string;
  fileUrl: string;
}

export async function generateQrPngToPath(
  url: string,
  cacheDir: string,
  size = 220,
): Promise<GeneratedQrCode> {
  await mkdir(cacheDir, { recursive: true });
  const hash = createHash("sha256")
    .update(`${size}:${url}`)
    .digest("hex")
    .slice(0, 24);
  const filePath = path.join(cacheDir, `qr-${size}-${hash}.png`);

  try {
    await access(filePath);
  } catch {
    await QRCode.toFile(filePath, url, {
      type: "png",
      width: size,
      margin: 3,
      errorCorrectionLevel: "M",
      color: {
        dark: "#000000",
        light: "#ffffff",
      },
    });
  }

  return {
    filePath,
    fileUrl: pathToFileURL(filePath).href,
  };
}
