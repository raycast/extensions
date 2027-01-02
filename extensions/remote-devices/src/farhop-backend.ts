import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { collectDevices, devicePrefix, serializeDeviceValue } from "./devices-logic";
import { requireFarhopCli, readFarhopJson } from "./farhop-cli";
import { collectRecents, serializeRecentValue } from "./recents-logic";

export function isFarhopEnabled(prefs = getPreferenceValues<Preferences>()): boolean {
  return prefs?.useFarhop === true;
}

let initialization: Promise<void> | undefined;

export function resetFarhopBackendForTests(): void {
  initialization = undefined;
}

async function initializeFarhop(): Promise<void> {
  await requireFarhopCli();

  const dataDir = process.env.FARHOP_DATA_DIR?.trim();
  const marker = dataDir ? `farhop-import-v1:${dataDir}` : "farhop-import-v1";
  if ((await LocalStorage.getItem(marker)) === true) return;

  const items = (await LocalStorage.allItems()) ?? {};
  const dump = Object.fromEntries([
    ...collectDevices(items).map((device) => [devicePrefix + device.nickname, serializeDeviceValue(device)]),
    ...collectRecents(items).recents.map((recent) => [recent.key, serializeRecentValue(recent)]),
  ]);
  const summary = await readFarhopJson<{
    ok?: unknown;
    skipped_devices?: number;
    skipped_recents?: number;
    stripped_alternate_urls?: number;
  }>("import-raycast-tolerant", JSON.stringify(dump));
  if (summary?.ok !== true) {
    throw new Error("Farhop import did not complete.");
  }
  await LocalStorage.setItem(marker, true);
  const skippedDevices = summary.skipped_devices ?? 0;
  const skippedRecents = summary.skipped_recents ?? 0;
  const skippedUrls = summary.stripped_alternate_urls ?? 0;
  if (skippedDevices || skippedRecents || skippedUrls) {
    await showFailureToast(
      new Error(
        `Skipped ${skippedDevices} devices, ${skippedRecents} recents, and ${skippedUrls} alternate URLs. The originals are still in Raycast's migration backup.`,
      ),
      { title: "Some Raycast Data Could Not Be Imported" },
    );
  }
}

export async function ensureFarhopBackend(): Promise<void> {
  initialization ??= initializeFarhop().catch((error: unknown) => {
    initialization = undefined;
    throw error;
  });
  await initialization;
}
