import { environment, LocalStorage } from "@raycast/api";
import { lockedProfileStore } from "./lib/profileLock";

export const profileStore = lockedProfileStore(LocalStorage, environment.supportPath);
