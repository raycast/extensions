import { environment } from "@raycast/api";
import { WidgetCache, WidgetDiskStore } from "./widget-cache";

export const WIDGET_REFRESH_MS = 30_000;
export const TRAINING_SNAPSHOT_KEY = "training-snapshot:readiness-load";
export const RECOVERY_SNAPSHOT_KEY = "recovery-snapshot";
const store = new WidgetDiskStore(environment.supportPath);

export function getWidgetCache(connection: string) {
  return new WidgetCache(store, connection);
}

// Check both sides of a request: sign-out/reconnect can happen while it runs.
// A late response must never be published or rendered for another connection.
export async function loadForConnection<T>(
  connection: string,
  readConnection: () => Promise<string | undefined>,
  load: () => Promise<T>,
): Promise<T> {
  if ((await readConnection()) !== connection)
    throw new Error("Shape connection changed. Refresh to continue.");
  const value = await load();
  if ((await readConnection()) !== connection)
    throw new Error("Shape connection changed. Refresh to continue.");
  return value;
}
