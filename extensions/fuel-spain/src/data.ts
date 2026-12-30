import { environment } from "@raycast/api";
import { readFile, mkdir, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { parseDataset, type Dataset } from "./core";
const endpoints = [
  "https://energia.serviciosmin.gob.es/ServiciosRestCarburantes/PreciosCarburantes/EstacionesTerrestres/",
  "https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/",
];
export async function getData(
  force = false,
): Promise<{ data: Dataset; stale: boolean }> {
  const path = join(environment.supportPath, "fuel-data-v1.json");
  let cached: Dataset | undefined;
  try {
    const candidate = JSON.parse(await readFile(path, "utf8")) as Dataset;
    if (candidate.stations?.length && Number.isFinite(candidate.fetchedAt))
      cached = candidate;
  } catch {
    /* first run */
  }
  if (!force && cached && Date.now() - cached.fetchedAt < 15 * 60 * 1000)
    return { data: cached, stale: false };
  // Leave time for cache fallback and widget rendering before Raycast's deadline.
  const deadline = AbortSignal.timeout(20000);
  for (const endpoint of endpoints) {
    if (deadline.aborted) break;
    try {
      const response = await fetch(endpoint, {
        signal: AbortSignal.any([deadline, AbortSignal.timeout(10000)]),
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = parseDataset(await response.json());
      try {
        await mkdir(environment.supportPath, { recursive: true });
        const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
        await writeFile(tmp, JSON.stringify(data));
        await rename(tmp, path);
      } catch {
        /* cache failure does not invalidate fresh results */
      }
      return { data, stale: false };
    } catch {
      /* try alternative official endpoint */
    }
  }
  if (cached) return { data: cached, stale: true };
  throw new Error(
    "Unable to reach the ministry. Check your internet connection and try again.",
  );
}
