import { createWriteStream } from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const STALL_TIMEOUT_MS = 60_000;

export async function download(url: string, destination: string, stallTimeout = STALL_TIMEOUT_MS): Promise<void> {
  const controller = new AbortController();
  const watchdog = setTimeout(() => controller.abort(new Error("The download stalled")), stallTimeout);
  const watchProgress = new Transform({
    transform(chunk, _encoding, done) {
      watchdog.refresh();
      done(null, chunk);
    },
  });
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "raycast-auto-updates" },
      signal: controller.signal,
    });
    if (!response.ok || !response.body) throw new Error(`Download failed with status ${response.status}`);
    await pipeline(Readable.fromWeb(response.body), watchProgress, createWriteStream(destination), {
      signal: controller.signal,
    });
  } catch (error) {
    throw controller.signal.aborted ? controller.signal.reason : error;
  } finally {
    clearTimeout(watchdog);
  }
}
