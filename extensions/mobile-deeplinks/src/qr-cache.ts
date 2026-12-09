import { environment } from "@raycast/api";
import path from "node:path";
import { QR_CACHE_MAX_FILES, generateQrPngToPath } from "./qr";

export async function getQrCodeFileUrl(
  url: string,
  size = 220,
): Promise<string> {
  const cacheDir = path.join(environment.supportPath, "qr-cache");
  const { fileUrl } = await generateQrPngToPath(
    url,
    cacheDir,
    size,
    QR_CACHE_MAX_FILES,
  );
  return fileUrl;
}
