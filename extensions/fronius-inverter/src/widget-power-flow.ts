import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { lock } from "proper-lockfile";
import { fetchPowerFlowRealtimeData } from "./api";
import type { PowerFlowRealtimeDataResponse } from "./types";

type Snapshot = { savedAt: number; response: PowerFlowRealtimeDataResponse };

export async function readWidgetPowerFlow(baseUrl: string, supportPath: string) {
  // Each widget runs independently, including while hidden. Coordinate through the extension's shared directory.
  const path = join(supportPath, "power-flow-" + createHash("sha256").update(baseUrl).digest("hex") + ".json");
  await mkdir(supportPath, { recursive: true });
  const release = await lock(path, {
    realpath: false,
    stale: 15_000,
    retries: { retries: 64, minTimeout: 250, maxTimeout: 250, factor: 1 },
  });
  try {
    try {
      const sample: Snapshot = JSON.parse(await readFile(path, "utf8"));
      const age = Date.now() - sample.savedAt;
      if (age >= 0 && age < 5_000 && sample.response?.Body?.Data?.Site && sample.response.Head?.Timestamp) {
        return sample.response;
      }
    } catch {
      // The first reader, or a reader after an interrupted write, fetches a new sample.
    }

    const started = Date.now();
    try {
      const response = await fetchPowerFlowRealtimeData(baseUrl);
      await writeFile(path, JSON.stringify({ savedAt: Date.now(), response }), { mode: 0o600 });
      return response;
    } catch (error) {
      // Without a reusable sample, the waiting card may retry. Respect the inverter's request interval.
      await delay(Math.max(0, 1_000 - (Date.now() - started)));
      throw error;
    }
  } finally {
    await release();
  }
}
