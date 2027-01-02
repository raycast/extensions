import { launchCommand, LaunchType, LocalStorage } from "@raycast/api";
import { ask } from "./sonora";

/** Where the default was kept when there was one for all services. */
const SHARED_KEY = "quick-add-playlist";

/** Each service has playlists of its own, so each has its own default. */
async function key() {
  const service = await ask<string | null>("provider");
  return service ? `default-playlist-${service}` : SHARED_KEY;
}

/** The id of the default playlist, which "Add Current Song to Default Playlist" uses. */
export async function getDefaultId() {
  return (await LocalStorage.getItem<string>(await key())) ?? (await LocalStorage.getItem<string>(SHARED_KEY));
}

export async function setDefaultId(id: string) {
  await LocalStorage.setItem(await key(), id);
  await refreshDefaultName();
}

/** Updates the name shown next to that command. It fails if the command is disabled. */
export function refreshDefaultName() {
  return launchCommand({ name: "quick-add", type: LaunchType.Background }).catch(() => {});
}
