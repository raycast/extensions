import { AccountCount, CountStatus } from "../counts";

const numberFormat = new Intl.NumberFormat();
const dateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function getCountDisplay(label: string, result?: AccountCount) {
  if (!result || result.status === CountStatus.Unavailable) {
    return;
  }

  const updated = `${label} · Updated ${dateTimeFormat.format(result.count.updatedAt)}`;
  const isStale = result.status === CountStatus.Stale;

  return {
    value: numberFormat.format(result.count.value),
    isStale,
    tooltip: isStale ? `${updated} · Stale · ${result.error}` : updated,
  };
}
