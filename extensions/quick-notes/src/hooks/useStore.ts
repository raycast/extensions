import { useSyncExternalStore } from "react";
import { getStore, subscribe } from "../services/store";
import type { StoreSnapshot } from "../storage/store";

/** The notes and tags as they are on disk, kept current while the view is open. */
export const useStore = (): StoreSnapshot => useSyncExternalStore(subscribe, getStore);
