import { Action, ActionPanel, Icon, showToast, Toast } from "@raycast/api";
import { showFailureToast, useLocalStorage } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useEffect, useRef } from "react";
import {
  COUPON_NOTIFICATION_SESSION_KEY,
  getCouponNotificationSession,
  normalizeCouponNotificationSession,
} from "./coupon-notification-settings";
import { checkForNewCouponNotifications, sendTestCouponNotification } from "./coupon-notifications";

export function useCouponNotifications() {
  const { value, setValue, isLoading } = useLocalStorage<string | boolean | null>(
    COUPON_NOTIFICATION_SESSION_KEY,
    null,
  );
  const session = normalizeCouponNotificationSession(value);
  const enabled = process.platform !== "darwin" || value === undefined ? undefined : session !== undefined;
  const checkedOnOpen = useRef(false);
  const isUpdating = useRef(false);

  useEffect(() => {
    if (isLoading || enabled === undefined || checkedOnOpen.current) return;
    checkedOnOpen.current = true;
    if (session === undefined) return;

    let cancelled = false;
    void checkForNewCouponNotifications(session).catch(async (error) => {
      if (!cancelled) await showFailureToast(error, { title: "Could Not Check for New Coupons" });
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, isLoading, session]);

  async function toggle() {
    if (enabled === undefined || isUpdating.current) return;

    const next = enabled ? null : randomUUID();
    const verb = next === null ? "Disable" : "Enable";
    isUpdating.current = true;
    try {
      try {
        await setValue(next);
        // The hook reports write errors itself, so confirm the session was saved.
        if ((await getCouponNotificationSession()) !== (next ?? undefined)) return;
      } catch (error) {
        await showFailureToast(error, { title: `Could Not ${verb} Coupon Notifications` });
        return;
      }

      if (next !== null) {
        try {
          await checkForNewCouponNotifications(next);
        } catch (error) {
          await showFailureToast(error, { title: "Coupon Notifications Enabled, but Check Failed" });
          return;
        }
      }

      await showToast(Toast.Style.Success, `Coupon Notifications ${next === null ? "Disabled" : "Enabled"}`);
    } finally {
      isUpdating.current = false;
    }
  }

  return { enabled, toggle };
}

export function NotificationAction({ enabled, onToggle }: { enabled: boolean; onToggle: () => Promise<void> }) {
  async function sendTestNotification() {
    try {
      await sendTestCouponNotification();
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Request Test Notification" });
      return;
    }

    await showToast(
      Toast.Style.Success,
      "Test Notification Requested",
      "Whether it appears depends on your macOS notification settings.",
    );
  }

  return (
    <ActionPanel.Section title="Notifications">
      <Action
        title={enabled ? "Disable Coupon Notifications" : "Enable Coupon Notifications"}
        icon={enabled ? Icon.BellDisabled : Icon.Bell}
        onAction={onToggle}
      />
      <Action title="Send Test Notification" icon={Icon.Bell} onAction={sendTestNotification} />
    </ActionPanel.Section>
  );
}
