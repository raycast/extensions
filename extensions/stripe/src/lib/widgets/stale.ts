import { STALE_AFTER_INTERVALS, WIDGET_INTERVALS, type WidgetName } from "@src/lib/widgets/constants";
import { formatUpdatedAt } from "@src/lib/widgets/time";

/**
 * Stale marking for widget items. No Raycast imports here, so this module is unit tested.
 */

/** Whether data loaded at `updatedAt` (unix ms) is out of date: older than two refresh intervals, or the last refresh failed. */
export const isStale = (updatedAt: number, widget: WidgetName, now: number, refreshFailed = false): boolean =>
  refreshFailed || now - updatedAt > STALE_AFTER_INTERVALS * WIDGET_INTERVALS[widget];

/**
 * Props for a stat or list item: `isStale` and a tooltip that always names the account (`label`), adding when the data
 * is from once it is stale, e.g. "Acme GmbH · Live · Updated 09:30".
 */
export const getStaleProps = (options: {
  updatedAt: number | undefined;
  widget: WidgetName;
  label: string;
  now?: number;
  refreshFailed?: boolean;
  detail?: string;
}): { isStale?: boolean; tooltip: string } => {
  const { updatedAt, widget, label, now = Date.now(), refreshFailed = false, detail } = options;
  const base = [detail, label].filter(Boolean).join(" · ");
  if (updatedAt === undefined || !isStale(updatedAt, widget, now, refreshFailed)) return { tooltip: base };
  return { isStale: true, tooltip: `${base} · ${formatUpdatedAt(updatedAt, now)}` };
};
