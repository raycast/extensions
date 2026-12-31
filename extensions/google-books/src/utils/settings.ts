import { openExtensionPreferences, popToRoot } from "@raycast/api";

/** An open command doesn't see a newly added key, so close it and let the next launch read the key. */
export async function openSettings() {
  await openExtensionPreferences();
  await popToRoot();
}
