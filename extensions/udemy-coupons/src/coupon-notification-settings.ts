import { LocalStorage } from "@raycast/api";

const ENABLED_KEY = "coupon-notifications-enabled";
export const COUPON_NOTIFICATION_STATE_KEY = "coupon-notifications-v1";

export async function getCouponNotificationsEnabled(): Promise<boolean> {
  return (await LocalStorage.getItem<boolean>(ENABLED_KEY)) === true;
}

export async function setCouponNotificationsEnabled(enabled: boolean): Promise<void> {
  // Start from a fresh baseline every time notifications are enabled.
  if (enabled) await LocalStorage.removeItem(COUPON_NOTIFICATION_STATE_KEY);
  await LocalStorage.setItem(ENABLED_KEY, enabled);
}
