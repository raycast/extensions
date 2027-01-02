import { openExtensionPreferences } from "@raycast/api";

export default async function Command(): Promise<void> {
  await openExtensionPreferences();
}
