import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { get } from "node:https";
import type { IncomingMessage } from "node:http";
import { pipeline } from "node:stream/promises";

type DownloadOptions = {
  onProgress?: (percent: number) => void;
  sha256: string;
};

export async function download(url: string, path: string, { sha256, onProgress }: DownloadOptions): Promise<void> {
  let target = new URL(url);
  for (let redirects = 0; redirects < 10; redirects++) {
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      get(target, resolve).on("error", reject);
    });
    const { statusCode, headers } = response;
    if (statusCode && statusCode >= 300 && statusCode < 400 && headers.location) {
      response.destroy();
      target = new URL(headers.location, target);
      continue;
    }
    if (statusCode !== 200) {
      response.destroy();
      throw new Error(`Download failed with status ${statusCode}`);
    }

    const size = Number(headers["content-length"]);
    let bytes = 0;
    let lastPercent = -1;
    response.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (!size || !onProgress) return;
      const percent = Math.floor((bytes / size) * 100);
      if (percent !== lastPercent) onProgress(percent);
      lastPercent = percent;
    });

    try {
      await pipeline(response, createWriteStream(path));
      // Verify the archive on disk without buffering the entire CLI in memory.
      const hash = createHash("sha256");
      for await (const chunk of createReadStream(path)) hash.update(chunk);
      if (hash.digest("hex") !== sha256) throw new Error("Bitwarden CLI checksum mismatch.");
      return;
    } catch (error) {
      await rm(path, { force: true });
      throw error;
    }
  }
  throw new Error("Too many download redirects.");
}
