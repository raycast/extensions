import { environment } from "@raycast/api";
import { WidgetCache, WidgetDiskStore } from "./widget-cache";

export const WIDGET_REFRESH_MS = 30_000;
export const TRAINING_SNAPSHOT_KEY = "training-snapshot:readiness-load";
export const RECOVERY_SNAPSHOT_KEY = "recovery-snapshot";
export const widgetCache = new WidgetCache(
  new WidgetDiskStore(environment.supportPath),
);
