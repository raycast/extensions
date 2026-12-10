import {
  Alert,
  Clipboard,
  closeMainWindow,
  confirmAlert,
  Icon,
  LaunchProps,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { randomInt } from "node:crypto";
import { showFailureToast } from "@raycast/utils";
import { getActiveProfileConfig } from "@src/utils/profile-storage";
import { handleStripeError } from "@src/utils/error-handling";
import { createStripeClient } from "@src/lib/stripe-client";
import { createIdempotencyKey } from "@src/lib/idempotency";
import { parsePercentOff } from "@src/lib/coupons";
import { formatMutationMessage, formatMutationTitle, getEnvironmentName } from "@src/lib/mutation-summary";
import { formatAccountScope } from "@src/lib/account-switch";
import { classifyStripeError, PERMISSION_DENIED_MESSAGE } from "@src/lib/key-validation";
import { openManageAccounts } from "@src/components/organisms/profile-switcher";

interface QuickCouponArguments {
  percentage: string;
}

const CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

const generateCouponCode = () =>
  Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");

/**
 * Creates a "forever" percent-off coupon in the active profile and environment, after a confirmation that
 * names both. Never falls back to the other environment's key: a missing key is reported instead.
 */
export default async function CreateCouponQuick(props: LaunchProps<{ arguments: QuickCouponArguments }>) {
  const { percentage } = props.arguments;
  let config: Awaited<ReturnType<typeof getActiveProfileConfig>>;
  try {
    config = await getActiveProfileConfig();
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't Load Stripe Accounts" });
    return;
  }
  const { activeProfile, activeEnvironment } = config;

  if (!activeProfile) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No Stripe Account",
      message: "Add one in Manage Stripe Accounts.",
    });
    return;
  }

  if (activeProfile.readOnly) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Account Is Read-only",
      message: `${activeProfile.name} is read-only. Nothing was created.`,
      primaryAction: { title: "Manage Accounts", onAction: () => void openManageAccounts() },
    });
    return;
  }

  const apiKey = activeEnvironment === "test" ? activeProfile.testApiKey : activeProfile.liveApiKey;
  if (!apiKey) {
    await showToast({
      style: Toast.Style.Failure,
      title: `${getEnvironmentName(activeEnvironment)} Key Missing`,
      message: `Add one for ${activeProfile.name}, or switch environment.`,
    });
    return;
  }

  const parsedPercent = parsePercentOff(percentage);
  if (!parsedPercent.ok) {
    await showToast({ style: Toast.Style.Failure, title: "Invalid Percentage", message: parsedPercent.error });
    return;
  }
  const percentOff = parsedPercent.value;

  const code = generateCouponCode();
  const confirmed = await confirmAlert({
    title: formatMutationTitle(`Create ${percentOff}% Off Coupon?`, activeEnvironment),
    message: formatMutationMessage({
      title: "Create coupon",
      details: [`Discount: ${percentOff}% off, forever`, `Code: ${code}`],
      profileName: activeProfile.name,
      environment: activeEnvironment,
      liveWarning: "Live mode: customers can redeem this coupon right away.",
    }),
    icon: Icon.PlusCircle,
    primaryAction: { title: "Create Coupon", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) return;

  try {
    await closeMainWindow();
    const coupon = await createStripeClient(apiKey).coupons.create(
      { id: code, percent_off: percentOff, duration: "forever", name: `${percentOff}% Off Coupon` },
      { idempotencyKey: createIdempotencyKey("coupon") },
    );

    await Clipboard.copy(coupon.id);
    // Short enough for the one-line HUD; the account and environment stay in it.
    await showHUD(
      `Copied ${coupon.id} · ${percentOff}% Off · ${formatAccountScope(activeProfile.name, activeEnvironment)}`,
    );
  } catch (error) {
    if (classifyStripeError(error) === "permission") {
      await showFailureToast(error, { title: "Failed to create coupon", message: PERMISSION_DENIED_MESSAGE });
      return;
    }
    await handleStripeError(error, "create coupon", activeEnvironment);
  }
}
