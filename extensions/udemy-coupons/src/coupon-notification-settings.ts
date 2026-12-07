import { LocalStorage } from "@raycast/api";

export const COUPON_NOTIFICATION_SESSION_KEY = "coupon-notifications-enabled";
export const COUPON_NOTIFICATION_STATE_KEY = "coupon-notifications-v1";

export function normalizeCouponNotificationSession(value: unknown): string | undefined {
  // Existing development installs stored the opt-in as a boolean.
  if (value === true) return "legacy";
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export async function getCouponNotificationSession(): Promise<string | undefined> {
  const value = await LocalStorage.getItem<string | boolean>(COUPON_NOTIFICATION_SESSION_KEY);
  return normalizeCouponNotificationSession(typeof value === "string" ? JSON.parse(value) : value);
}
