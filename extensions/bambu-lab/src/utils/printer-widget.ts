import { getPreferenceValues, LaunchType, launchCommand, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { formatTime } from "./format";
import { getPrintProgress, hasActiveJob } from "./printer-status";
import { PrinterStatus } from "./types";

const VISIBLE_REFRESH_MS = 30_000;

interface WidgetPreferences {
  showProgress?: boolean;
  showRemainingTime?: boolean;
  showTemperatures?: boolean;
  showJob?: boolean;
  showLayers?: boolean;
  showAms?: boolean;
}

export function getWidgetPreferences() {
  const prefs = getPreferenceValues<WidgetPreferences>();
  return {
    showProgress: prefs.showProgress ?? true,
    showRemainingTime: prefs.showRemainingTime ?? true,
    showTemperatures: prefs.showTemperatures ?? true,
    showJob: prefs.showJob ?? true,
    showLayers: prefs.showLayers ?? true,
    showAms: prefs.showAms ?? true,
  };
}

export function getProgress(
  status: PrinterStatus | undefined,
  { showProgress, showRemainingTime }: ReturnType<typeof getWidgetPreferences>,
): Widget.Accessory[] {
  if (!status || !hasActiveJob(status)) return [];

  const progress = showProgress ? getPrintProgress(status) : undefined;
  const remaining = status.mc_remaining_time;
  return [
    ...(progress ? [progress] : []),
    ...(showRemainingTime && typeof remaining === "number" && Number.isFinite(remaining) && remaining > 0
      ? [{ text: formatTime(remaining), tooltip: "Time Remaining" }]
      : []),
  ];
}

export function openManagePrinter(printerId?: string) {
  return launchCommand({
    name: "bambulab-control",
    type: LaunchType.UserInitiated,
    context: printerId ? { printerId } : undefined,
  });
}

export function usePrinterWidget<T>(load: () => Promise<T>) {
  const result = usePromise(load, [], { onError: () => {} });
  const { revalidate } = result;

  useEffect(() => {
    const timer = setInterval(revalidate, VISIBLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  return result;
}
