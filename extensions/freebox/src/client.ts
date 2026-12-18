import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { createClient, serverOrigin } from "./api";

const preferences = getPreferenceValues<Preferences>();
export const origin = serverOrigin(preferences.freeboxHost);
export const storageKey = "pairing:" + origin;
export const { request, pair, status } = createClient(
  origin,
  async () => preferences.appToken || (await LocalStorage.getItem<string>(storageKey)),
);
