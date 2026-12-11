import { LocalStorage, showHUD, showToast, Toast } from "@raycast/api";
import { basename } from "node:path";
import { conflictHandlers } from "../create-flow";
import { probeCapabilities } from "../convert/capabilities";
import { commonConversions, convertFile } from "../convert/registry";
import type { Capabilities, Conversion } from "../convert/types";
import { FileKitError } from "../errors";
import { fingerprint } from "../filesystem/stat";
import type { OperationItem } from "../operations/types";
import type { Preferences } from "../prefs";
import { plural, recordOperation } from "./flows";

let cached: Promise<Capabilities> | undefined;

const CACHE_KEY = "capabilities-cache";
const CACHE_TTL = 24 * 60 * 60 * 1000;

interface StoredCaps {
  at: number;
  paths: string;
  sipsRead: string[];
  sipsWrite: string[];
  tools: Capabilities["tools"];
}

async function cachedProbe(paths: string[]): Promise<Capabilities> {
  const key = paths.join(":");
  try {
    const raw = await LocalStorage.getItem<string>(CACHE_KEY);
    if (raw) {
      const c = JSON.parse(raw) as StoredCaps;
      if (c.paths === key && Date.now() - c.at < CACHE_TTL && Array.isArray(c.sipsRead)) {
        return { sipsRead: new Set(c.sipsRead), sipsWrite: new Set(c.sipsWrite), tools: c.tools };
      }
    }
  } catch {
    // a damaged cache is simply rebuilt
  }
  const caps = await probeCapabilities(paths);
  const stored: StoredCaps = {
    at: Date.now(),
    paths: key,
    sipsRead: [...caps.sipsRead],
    sipsWrite: [...caps.sipsWrite],
    tools: caps.tools,
  };
  await LocalStorage.setItem(CACHE_KEY, JSON.stringify(stored)).catch(() => undefined);
  return caps;
}

/** Tool detection, cached for a day (Diagnostics → Run Again refreshes it). */
export function capabilities(prefs: Preferences): Promise<Capabilities> {
  cached ??= cachedProbe(prefs.executablePaths);
  return cached;
}

export async function clearCapabilitiesCache(): Promise<void> {
  cached = undefined;
  await LocalStorage.removeItem(CACHE_KEY);
}

export async function availableConversions(paths: string[], prefs: Preferences): Promise<Conversion[]> {
  return commonConversions(paths, await capabilities(prefs));
}

/** Converts each file, with a progress toast that can be cancelled. Outputs are recorded for Undo. */
export async function convertSelection(
  paths: string[],
  conversion: Conversion,
  prefs: Preferences,
  maxDimension?: number,
) {
  const caps = await capabilities(prefs);
  const controller = new AbortController();
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `${conversion.label}: ${paths.length === 1 ? basename(paths[0]) : plural(paths.length, "file")}…`,
    primaryAction: { title: "Cancel", onAction: () => controller.abort() },
  });
  const handlers = conflictHandlers(prefs);
  const records: OperationItem[] = [];
  const failures: string[] = [];
  let skipped = 0;
  for (const [i, path] of paths.entries()) {
    if (controller.signal.aborted) {
      break;
    }
    const prefix = paths.length > 1 ? `${i + 1} of ${paths.length}` : "";
    toast.message = prefix || undefined;
    try {
      const result = await convertFile(
        path,
        conversion.id,
        {
          quality: prefs.quality,
          maxDimension,
          signal: controller.signal,
          onProgress: (f) => {
            toast.message = `${prefix ? `${prefix} · ` : ""}${Math.round(f * 100)}%`;
          },
        },
        caps,
        handlers,
      );
      if (result.status === "skipped") {
        skipped += 1;
        continue;
      }
      const print = await fingerprint(result.path, { tree: true });
      if (print) {
        records.push({ path: result.path, fingerprint: print });
      }
    } catch (error) {
      if (controller.signal.aborted) {
        break;
      }
      failures.push(`${basename(path)}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  await recordOperation(
    prefs,
    "convert",
    `${conversion.label}: ${records.length === 1 ? basename(records[0].path) : plural(records.length, "file")}`,
    records,
  );
  await toast.hide();
  if (controller.signal.aborted) {
    await showHUD(`Cancelled after ${plural(records.length, "file")}`);
    return;
  }
  if (records.length === 0 && failures.length > 0) {
    throw new FileKitError("command-failed", `${conversion.label} failed`, failures[0]);
  }
  let title =
    records.length === 1 ? `Created “${basename(records[0].path)}”` : `Created ${plural(records.length, "file")}`;
  if (skipped > 0) title += `, ${skipped} skipped`;
  if (failures.length > 0) title += `, ${failures.length} failed`;
  await showHUD(title);
}

/** Runs one image tool on the selection, for the no-view commands. */
export async function runImageTool(paths: string[], prefs: Preferences, conversionId: string) {
  const conversions = await availableConversions(paths, prefs);
  const conversion = conversions.find((c) => c.id === conversionId);
  if (!conversion) {
    throw new FileKitError(
      "not-supported",
      conversionId === "image:optimize"
        ? "Select JPEG, HEIC or AVIF images"
        : conversionId === "doc:pdf"
          ? "Select Word, RTF, HTML, Markdown or text documents"
          : "Select JPEG, PNG, HEIC, TIFF or AVIF images",
    );
  }
  await convertSelection(paths, conversion, prefs);
}
