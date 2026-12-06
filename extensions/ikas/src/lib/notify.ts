import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import type { TodaySummary } from "./api";
import { SEEN_KEY } from "./credentials";
import { formatMoney, customerName } from "./format";
import { PACKAGE_STATUSES } from "./filters";

interface Seen {
  /** orderedAt of the newest order already announced. */
  lastOrderedAt: number;
  /** Open cancel and return requests already announced. */
  requestIds: string[];
}

/**
 * macOS notification through AppleScript; Raycast has no notification API of its own.
 * Order and customer text comes from ikas, so it is passed as arguments, never put into the script.
 */
const NOTIFY_SCRIPT = `
on run argv
  display notification (item 2 of argv) with title (item 1 of argv) sound name "Glass"
end run
`;

async function notify(title: string, message: string) {
  await runAppleScript(NOTIFY_SCRIPT, [title, message]);
}

/**
 * Announces orders and requests that arrived since the last refresh. The first run only
 * remembers what is there, so connecting a store does not set off a burst of old news.
 */
export async function notifyChanges(summary: TodaySummary): Promise<void> {
  const prefs = getPreferenceValues<Preferences.Today>();
  const raw = await LocalStorage.getItem<string>(SEEN_KEY);
  const seen: Seen | null = raw ? (JSON.parse(raw) as Seen) : null;

  const newest = Math.max(seen?.lastOrderedAt ?? 0, ...summary.orders.map((order) => order.orderedAt ?? 0));
  const next: Seen = { lastOrderedAt: newest, requestIds: summary.requests.map((request) => request.id) };
  await LocalStorage.setItem(SEEN_KEY, JSON.stringify(next));
  if (!seen) return;

  try {
    if (prefs.notifyNewOrders) {
      const fresh = summary.orders.filter((order) => (order.orderedAt ?? 0) > seen.lastOrderedAt);
      if (fresh.length === 1) {
        const order = fresh[0];
        await notify(
          `Yeni sipariş #${order.orderNumber ?? "-"}`,
          `${customerName(order)} · ${formatMoney(order.totalFinalPrice, order.currencyCode)}`,
        );
      } else if (fresh.length > 1) {
        await notify(`${fresh.length} yeni sipariş`, fresh.map((order) => `#${order.orderNumber ?? "-"}`).join(", "));
      }
    }
    if (prefs.notifyRequests) {
      const known = new Set(seen.requestIds);
      for (const request of summary.requests.filter((item) => !known.has(item.id)).slice(0, 3)) {
        const status = PACKAGE_STATUSES[request.orderPackageStatus as keyof typeof PACKAGE_STATUSES] ?? "Talep";
        const name =
          request.customer?.fullName ||
          [request.shippingAddress?.firstName, request.shippingAddress?.lastName].filter(Boolean).join(" ");
        await notify(`${status}: #${request.orderNumber ?? "-"}`, name || "ikas");
      }
    }
  } catch {
    // A notification that fails to show should not break the menu bar.
  }
}
