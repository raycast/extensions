import { getPreferenceValues } from "@raycast/api";
import { type Duration, formatDistance, intlFormat } from "date-fns";

export function formatDuration(duration: Duration, options?: Intl.DurationFormatOptions): string {
  return new Intl.DurationFormat("en", { style: "long", ...options }).format(duration);
}

export function formatTime(date: Date | number, options: Intl.DateTimeFormatOptions = {}): string {
  const { clock24 } = getPreferenceValues<ExtensionPreferences>();

  return intlFormat(date, {
    ...(options.timeStyle || options.dateStyle ? {} : { hour: "numeric", minute: "numeric" }),
    hour12: options.hourCycle === undefined ? !clock24 : undefined,
    ...options,
  });
}

export function formatTimeRange(from: Date | number, to: Date | number) {
  return `${formatTime(from)} — ${formatTime(to)}`;
}

export function formatRelativeTime(date: Date | number): string {
  return formatDistance(Date.now(), date);
}
