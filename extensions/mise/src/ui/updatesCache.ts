import { Cache } from "@raycast/api";
import type { MiseStorage } from "../mise/locate";
import { dropUpdates } from "../mise/updates";

// A Cache reads its index once, when it is created, and every write saves that whole index. One created per call
// sees what other commands have written since and doesn't undo it.
const open = () => new Cache({ namespace: "updates" });

export const updatesStorage: MiseStorage = {
  get: (key) => open().get(key),
  set: (key, value) => open().set(key, value),
};

// For anything that may have changed the installed tools, so that the Tool Updates widget counts again.
export function forgetUpdates(): void {
  try {
    dropUpdates(updatesStorage, Date.now());
  } catch (error) {
    // A full disk fails this write too, and the caller still has to report what mise did.
    console.error("Could not drop the Tool Updates counts", error);
  }
}
