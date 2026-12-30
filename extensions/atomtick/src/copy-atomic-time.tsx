import { Clipboard, closeMainWindow, showHUD, showToast, Toast } from "@raycast/api";
import { ensureSynced, getAtomicNow } from "./lib/ntp";
import { formatDigitalTime } from "./lib/format";
import { getZonedTimeParts } from "./lib/timezone";

export default async function Command() {
  let synced = true;
  try {
    await ensureSynced();
  } catch (err) {
    synced = false;
    const message = err instanceof Error ? err.message : String(err);
    await showToast({ style: Toast.Style.Failure, title: "NTP sync failed", message });
  }

  const atomicMs = getAtomicNow();
  const iso = new Date(atomicMs).toISOString();
  const digital = formatDigitalTime(getZonedTimeParts(atomicMs));

  await Clipboard.copy(iso);
  await closeMainWindow();
  await showHUD(synced ? `Copied ${digital} (${iso})` : `Copied system time ${digital} (${iso})`);
}
