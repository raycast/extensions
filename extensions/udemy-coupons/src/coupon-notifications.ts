import { LocalStorage } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { courseDetailUrl, fetchAllCourses } from "./api";
import { COUPON_NOTIFICATION_STATE_KEY, getCouponNotificationsEnabled } from "./coupon-notification-settings";
import { checkForNewCoupons, type CouponNotificationState } from "./coupon-notification-state";

let inFlight: Promise<void> | undefined;

async function lookupCreatedAt(slug: string): Promise<string | null> {
  const response = await fetch(courseDetailUrl(slug), { signal: AbortSignal.timeout(15_000) });
  if (response.status === 404) return null; // The course expired after the list was fetched.
  if (!response.ok) throw new Error(`Could not check course details (HTTP ${response.status})`);
  const { data } = (await response.json()) as { data: { createdAt?: string | null } };
  return data.createdAt ?? null;
}

async function notify(title: string, message: string) {
  // Pass course titles as data, not as part of the AppleScript program.
  await runAppleScript(
    `on run argv
      display notification (item 1 of argv) with title (item 2 of argv)
    end run`,
    [message, title],
  );
}

export function sendTestCouponNotification(): Promise<void> {
  return notify("Udemy Coupons", "This is a test notification from Udemy Coupons.");
}

async function check() {
  if (process.platform !== "darwin" || !(await getCouponNotificationsEnabled())) return;

  const savedState = await LocalStorage.getItem<string>(COUPON_NOTIFICATION_STATE_KEY);
  const state = savedState ? (JSON.parse(savedState) as CouponNotificationState) : undefined;
  const checkedAt = Date.now();
  const courses = await fetchAllCourses({ pageSize: 100 }, AbortSignal.timeout(15_000));
  const candidates = courses.flatMap(({ courseid, slug, title }) => (courseid ? [{ courseid, slug, title }] : []));
  const { nextState, newCourses } = await checkForNewCoupons(state, candidates, checkedAt, lookupCreatedAt);
  if (!(await getCouponNotificationsEnabled())) return;

  if (newCourses.length > 0) {
    const title = newCourses.length === 1 ? "New Udemy coupon" : `${newCourses.length} new Udemy coupons`;
    const names = newCourses
      .slice(0, 3)
      .map((course) => course.title)
      .join("\n");
    await notify(title, newCourses.length > 3 ? `${names}\nAnd ${newCourses.length - 3} more` : names);
  }

  // If fetching or sending fails, keep the previous state so the next open can retry.
  if (await getCouponNotificationsEnabled()) {
    await LocalStorage.setItem(COUPON_NOTIFICATION_STATE_KEY, JSON.stringify(nextState));
  }
}

export function checkForNewCouponNotifications(): Promise<void> {
  inFlight ??= check().finally(() => {
    inFlight = undefined;
  });
  return inFlight;
}
