import { Color, Icon, LaunchType, launchCommand, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { formatTime } from "./format";
import { getPrinterState, getPrintProgress, getTemperatures, hasActiveJob } from "./printer-status";
import { PrinterStatus } from "./types";

const VISIBLE_REFRESH_MS = 30_000;

export function getPrinterStatusProps(status?: PrinterStatus) {
  const { label, color } = getPrinterState(status);
  return {
    icon: { source: Icon.Print, tintColor: color },
    subtitle: { value: label, color },
  };
}

export function getWidgetTemperatures(status?: PrinterStatus): Widget.Accessory[] {
  return getTemperatures(status).map(({ icon, text, tooltip }) => ({
    icon: { source: icon, tintColor: Color.SecondaryText },
    text,
    tooltip,
  }));
}

export function getProgress(
  status: PrinterStatus | undefined,
  { showProgress, showRemainingTime }: Pick<Preferences.Widgets.PrinterStatus, "showProgress" | "showRemainingTime">,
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
