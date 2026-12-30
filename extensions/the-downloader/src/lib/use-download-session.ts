import { useSyncExternalStore } from "react";
import { DownloadSession, DownloadSnapshot } from "./download-session.js";

/** Subscribe a component to a session; re-renders on every (throttled) update. */
export function useDownloadSession(session: DownloadSession): DownloadSnapshot {
  return useSyncExternalStore(session.subscribe, session.getSnapshot);
}
