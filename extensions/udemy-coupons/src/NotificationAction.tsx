import { Action, ActionPanel, Icon, showToast, Toast } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { getCouponNotificationsEnabled, setCouponNotificationsEnabled } from "./coupon-notification-settings";
import { checkForNewCouponNotifications, sendTestCouponNotification } from "./coupon-notifications";

export function useCouponNotifications() {
  const [enabled, setEnabled] = useState<boolean>();
  const current = useRef<{ enabled?: boolean; isUpdating: boolean }>({ isUpdating: false });

  useEffect(() => {
    if (process.platform !== "darwin") return;

    let cancelled = false;
    async function loadSettingAndCheck() {
      let value: boolean;
      try {
        value = await getCouponNotificationsEnabled();
      } catch {
        if (cancelled) return;
        await showToast(
          Toast.Style.Failure,
          "Could Not Load Coupon Notifications",
          "Reopen this command to try again.",
        );
        return;
      }

      if (cancelled) return;
      current.current.enabled = value;
      setEnabled(value);
      if (!value) return;

      try {
        await checkForNewCouponNotifications();
      } catch {
        if (cancelled) return;
        await showToast(Toast.Style.Failure, "Could Not Check for New Coupons", "Reopen this command to try again.");
      }
    }

    void loadSettingAndCheck();
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggle() {
    const setting = current.current;
    if (setting.enabled === undefined || setting.isUpdating) return;

    const next = !setting.enabled;
    const verb = next ? "Enable" : "Disable";
    setting.isUpdating = true;
    try {
      try {
        await setCouponNotificationsEnabled(next);
      } catch {
        await showToast(Toast.Style.Failure, `Could Not ${verb} Coupon Notifications`, "Try again from Actions.");
        return;
      }

      setting.enabled = next;
      setEnabled(next);

      if (next) {
        try {
          await checkForNewCouponNotifications();
        } catch {
          await showToast(
            Toast.Style.Failure,
            "Coupon Notifications Enabled, but Check Failed",
            "Reopen this command to try again.",
          );
          return;
        }
      }

      await showToast(Toast.Style.Success, `Coupon Notifications ${next ? "Enabled" : "Disabled"}`);
    } finally {
      setting.isUpdating = false;
    }
  }

  return { enabled, toggle };
}

export function NotificationAction({ enabled, onToggle }: { enabled: boolean; onToggle: () => Promise<void> }) {
  async function sendTestNotification() {
    try {
      await sendTestCouponNotification();
    } catch {
      await showToast(Toast.Style.Failure, "Could Not Request Test Notification", "Try again from Actions.");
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
